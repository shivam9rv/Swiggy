from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import (
    CouponRedemption,
    DeliveryAssignment,
    DeliveryPartner,
    Order,
    OrderItem,
    OrderItemCustomization,
    OrderStatusHistory,
    RestaurantProfile,
    User,
)
from app.services.helpers import money, setting_decimal
from app.services.notify import notify_user, publish_event
from app.services.payments import create_payment_intent, refund_payment
from app.services.pricing import load_cart, price_cart

ALLOWED_TRANSITIONS = {
    "placed": {"payment_confirmed", "payment_failed", "cancelled"},
    "payment_confirmed": {"restaurant_notified", "cancelled"},
    "restaurant_notified": {"accepted", "rejected", "cancelled"},
    "accepted": {"preparing", "cancelled"},
    "preparing": {"ready_for_pickup", "cancelled"},
    "ready_for_pickup": {"partner_assigned", "cancelled"},
    "partner_assigned": {"partner_at_restaurant", "cancelled"},
    "partner_at_restaurant": {"picked_up", "cancelled"},
    "picked_up": {"out_for_delivery"},
    "out_for_delivery": {"delivered"},
    "rejected": set(),
    "cancelled": set(),
    "delivered": set(),
    "payment_failed": set(),
}


def next_order_number(db: Session) -> str:
    count = db.query(Order).count() + 1
    return f"PR{datetime.now(timezone.utc).strftime('%y%m%d')}{count:05d}"


def record_status(db: Session, order: Order, to_status: str, actor_id: UUID | None, note: str | None = None) -> None:
    history = OrderStatusHistory(
        order_id=order.id,
        from_status=order.status,
        to_status=to_status,
        actor_user_id=actor_id,
        note=note,
    )
    db.add(history)
    order.status = to_status
    publish_event(
        f"order:{order.id}",
        {"type": "order_status", "order_id": str(order.id), "status": to_status, "note": note},
    )


def transition(db: Session, order: Order, to_status: str, actor_id: UUID | None, note: str | None = None) -> Order:
    allowed = ALLOWED_TRANSITIONS.get(order.status, set())
    if to_status not in allowed:
        raise HTTPException(400, f"Cannot move order from {order.status} to {to_status}")
    record_status(db, order, to_status, actor_id, note)
    return order


def place_order(
    db: Session,
    user: User,
    address_id: UUID,
    payment_method: str,
    delivery_instructions: str | None,
    tip_amount: Decimal = Decimal("0.00"),
) -> tuple[Order, dict]:
    cart = load_cart(db, user.id)
    if not cart.items or not cart.restaurant_id:
        raise HTTPException(400, "Cart is empty")
    restaurant = db.get(RestaurantProfile, cart.restaurant_id)
    if not restaurant or restaurant.verification_status != "approved" or restaurant.temporarily_closed or not restaurant.is_accepting_orders:
        raise HTTPException(400, "Restaurant is not accepting orders")
    priced = price_cart(db, cart, user.id)
    if priced["subtotal"] < priced["min_order_value"]:
        raise HTTPException(400, "Cart is below the restaurant minimum order value")
    if payment_method not in {"razorpay", "upi", "card", "netbanking", "cod"}:
        raise HTTPException(400, "Unsupported payment method")
    if payment_method == "cod":
        from app.services.helpers import setting

        if setting(db, "cod_enabled", "true") != "true":
            raise HTTPException(400, "Cash on delivery is disabled")

    tip = money(tip_amount)
    total = money(priced["total_amount"] + tip)
    order = Order(
        order_number=next_order_number(db),
        customer_id=user.id,
        restaurant_id=restaurant.id,
        address_id=address_id,
        status="placed",
        payment_method=payment_method,
        payment_status="pending",
        subtotal=priced["subtotal"],
        tax_amount=priced["tax_amount"],
        delivery_fee=priced["delivery_fee"],
        platform_fee=priced["platform_fee"],
        discount_amount=priced["discount_amount"],
        tip_amount=tip,
        total_amount=total,
        coupon_id=cart.coupon_id,
        delivery_instructions=delivery_instructions,
        special_instructions=cart.special_instructions,
        estimated_delivery_at=datetime.now(timezone.utc) + timedelta(minutes=restaurant.avg_prep_minutes + 20),
    )
    db.add(order)
    db.flush()
    record_status(db, order, "placed", user.id, "Order placed")
    # record_status overwrote from_status incorrectly on first call because status already placed.
    # Keep a clean initial history row.
    for line in priced["lines"]:
        oi = OrderItem(
            order_id=order.id,
            food_item_id=UUID(line["food_item_id"]),
            name=line["name"],
            quantity=line["quantity"],
            unit_price=money(line["unit_price"]),
            variant_name=line["variant_name"],
            special_instructions=line["special_instructions"],
        )
        db.add(oi)
        db.flush()
        for addon in line["addons"]:
            db.add(OrderItemCustomization(order_item_id=oi.id, addon_name=addon["name"], price=money(addon["price"])))

    payment = create_payment_intent(db, order)
    if cart.coupon_id and priced["discount_amount"] > 0:
        db.add(
            CouponRedemption(
                coupon_id=cart.coupon_id,
                user_id=user.id,
                order_id=order.id,
                discount_amount=priced["discount_amount"],
            )
        )

    for item in list(cart.items):
        db.delete(item)
    cart.restaurant_id = None
    cart.coupon_id = None
    cart.special_instructions = None

    if payment_method == "cod":
        confirm_cod(db, order, user.id)
    db.flush()
    from app.services.payments import checkout_payload

    return order, checkout_payload(payment)


def confirm_cod(db: Session, order: Order, actor_id: UUID) -> None:
    order.payment_status = "cod_pending"
    transition(db, order, "payment_confirmed", actor_id, "Cash on delivery authorized")
    notify_restaurant(db, order)


def confirm_paid_order(db: Session, order: Order, actor_id: UUID | None) -> None:
    if order.payment_status == "paid" and order.status != "placed":
        return
    order.payment_status = "paid"
    if order.status == "placed":
        transition(db, order, "payment_confirmed", actor_id, "Payment verified on server")
    notify_restaurant(db, order)


def notify_restaurant(db: Session, order: Order) -> None:
    if order.status == "payment_confirmed":
        transition(db, order, "restaurant_notified", None, "Restaurant notified")
    restaurant = db.get(RestaurantProfile, order.restaurant_id)
    if restaurant:
        notify_user(db, restaurant.owner_user_id, "New order", f"Order {order.order_number} is waiting for acceptance", {"order_id": str(order.id)})
    notify_user(db, order.customer_id, "Order confirmed", f"Order {order.order_number} was confirmed", {"order_id": str(order.id)})


def fail_payment(db: Session, order: Order, reason: str) -> None:
    order.payment_status = "failed"
    if order.status == "placed":
        transition(db, order, "payment_failed", order.customer_id, reason)
    notify_user(db, order.customer_id, "Payment failed", f"Payment for {order.order_number} failed", {"order_id": str(order.id)})


def cancel_order(db: Session, order: Order, actor_id: UUID, reason: str) -> Order:
    if order.status in {"delivered", "cancelled", "rejected", "picked_up", "out_for_delivery"}:
        raise HTTPException(400, "Order can no longer be cancelled")
    transition(db, order, "cancelled", actor_id, reason)
    order.cancellation_reason = reason
    if order.payment_status == "paid":
        from app.models import Payment

        payment = db.query(Payment).filter(Payment.order_id == order.id, Payment.status == "paid").first()
        if payment:
            refund_payment(db, payment, order.total_amount, reason)
            order.payment_status = "refunded"
    notify_user(db, order.customer_id, "Order cancelled", f"Order {order.order_number} was cancelled", {"order_id": str(order.id)})
    return order


def offer_delivery(db: Session, order: Order) -> DeliveryAssignment | None:
    existing = db.query(DeliveryAssignment).filter(DeliveryAssignment.order_id == order.id).first()
    if existing:
        return existing
    partner = (
        db.query(DeliveryPartner)
        .filter(
            DeliveryPartner.approval_status == "approved",
            DeliveryPartner.is_online.is_(True),
            DeliveryPartner.deleted_at.is_(None),
        )
        .first()
    )
    assignment = DeliveryAssignment(
        order_id=order.id,
        partner_id=partner.id if partner else None,
        status="offered" if partner else "unassigned",
        earnings_amount=setting_decimal(db, "partner_base_earning", "35.00"),
        tip_amount=order.tip_amount,
    )
    db.add(assignment)
    db.flush()
    if partner:
        notify_user(db, partner.user_id, "Delivery request", f"New delivery for order {order.order_number}", {"order_id": str(order.id)})
    return assignment

from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.api.serializers import address_out, order_out, user_out
from app.db.session import get_db
from app.models import (
    CartItem,
    CartItemCustomization,
    Coupon,
    CustomerAddress,
    CustomerProfile,
    DeviceToken,
    FoodAddon,
    FoodItem,
    FoodReview,
    Notification,
    Order,
    Payment,
    RestaurantProfile,
    RestaurantReview,
    SupportMessage,
    SupportTicket,
    User,
    Wishlist,
    WishlistItem,
)
from app.services.orders import cancel_order, confirm_paid_order, fail_payment, place_order
from app.services.payments import checkout_payload, local_dev_complete, verify_payment
from app.services.pricing import load_cart, price_cart

router = APIRouter(tags=["customer"])
customer_only = require_roles("customer")


class ProfileIn(BaseModel):
    full_name: str | None = None
    phone: str | None = None


class AddressIn(BaseModel):
    label: str = "Home"
    line1: str
    line2: str | None = None
    city: str
    pincode: str
    lat: Decimal
    lng: Decimal
    is_default: bool = False
    delivery_instructions: str | None = None


class CartAddIn(BaseModel):
    food_item_id: UUID
    quantity: int = Field(ge=1, default=1)
    variant_id: UUID | None = None
    addon_ids: list[UUID] = []
    special_instructions: str | None = None
    replace_cart: bool = False


class CartQtyIn(BaseModel):
    quantity: int = Field(ge=0)
    special_instructions: str | None = None


class CartInstructionsIn(BaseModel):
    special_instructions: str | None = None


class CouponIn(BaseModel):
    code: str


class CheckoutIn(BaseModel):
    address_id: UUID
    payment_method: str
    delivery_instructions: str | None = None
    tip_amount: Decimal = Decimal("0.00")


class VerifyPayIn(BaseModel):
    payment_id: UUID
    provider_payment_id: str
    signature: str
    frontend_success: bool | None = None


class ReviewIn(BaseModel):
    order_id: UUID
    rating: int = Field(ge=1, le=5)
    comment: str | None = None
    food_ratings: list[dict] = []


class TicketIn(BaseModel):
    subject: str
    body: str
    order_id: UUID | None = None


class MessageIn(BaseModel):
    body: str


class DeviceIn(BaseModel):
    token: str
    platform: str = "web"


def cart_payload(db: Session, user: User) -> dict:
    cart = load_cart(db, user.id)
    priced = price_cart(db, cart, user.id)
    restaurant = db.get(RestaurantProfile, cart.restaurant_id) if cart.restaurant_id else None
    return {
        "id": str(cart.id),
        "restaurant_id": str(cart.restaurant_id) if cart.restaurant_id else None,
        "restaurant_name": restaurant.name if restaurant else None,
        "one_restaurant_only": True,
        "restriction_message": "Your cart can contain items from only one restaurant at a time.",
        "special_instructions": cart.special_instructions,
        "pricing": {k: (str(v) if isinstance(v, Decimal) else v) for k, v in priced.items()},
    }


@router.get("/me/profile")
def profile(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    profile = db.query(CustomerProfile).filter(CustomerProfile.user_id == user.id).first()
    return {
        **user_out(user),
        "reward_points": profile.reward_points if profile else 0,
        "referral_code": profile.referral_code if profile else None,
    }


@router.patch("/me/profile")
def update_profile(payload: ProfileIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    if payload.full_name:
        user.full_name = payload.full_name
    if payload.phone:
        user.phone = payload.phone
    db.commit()
    return user_out(user)


@router.get("/addresses")
def list_addresses(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    rows = db.query(CustomerAddress).filter(CustomerAddress.user_id == user.id, CustomerAddress.deleted_at.is_(None)).all()
    return [address_out(a) for a in rows]


@router.post("/addresses")
def add_address(payload: AddressIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    if payload.is_default:
        db.query(CustomerAddress).filter(CustomerAddress.user_id == user.id).update({"is_default": False})
    addr = CustomerAddress(user_id=user.id, **payload.model_dump())
    db.add(addr)
    db.commit()
    db.refresh(addr)
    return address_out(addr)


@router.delete("/addresses/{address_id}")
def delete_address(address_id: UUID, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    addr = db.get(CustomerAddress, address_id)
    if not addr or addr.user_id != user.id:
        raise HTTPException(404, "Address not found")
    from app.services.helpers import utcnow

    addr.deleted_at = utcnow()
    db.commit()
    return {"deleted": True}


@router.get("/cart")
def get_cart(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    return cart_payload(db, user)


@router.post("/cart/items")
def add_cart_item(payload: CartAddIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    food = db.get(FoodItem, payload.food_item_id)
    if not food or not food.is_available:
        raise HTTPException(400, "Food item unavailable")
    cart = load_cart(db, user.id)
    if cart.restaurant_id and cart.restaurant_id != food.restaurant_id:
        if not payload.replace_cart:
            raise HTTPException(
                409,
                {
                    "code": "CART_RESTAURANT_MISMATCH",
                    "message": "Your cart has items from another restaurant. Clear the cart to add this item.",
                },
            )
        for item in list(cart.items):
            db.delete(item)
        cart.coupon_id = None
        db.flush()
    cart.restaurant_id = food.restaurant_id
    existing = next(
        (
            row
            for row in cart.items
            if row.food_item_id == food.id and row.variant_id == payload.variant_id and not payload.addon_ids and not row.customizations
        ),
        None,
    )
    if existing:
        existing.quantity += payload.quantity
        db.commit()
        return cart_payload(db, user)
    item = CartItem(
        cart_id=cart.id,
        food_item_id=food.id,
        variant_id=payload.variant_id,
        quantity=payload.quantity,
        special_instructions=payload.special_instructions,
    )
    db.add(item)
    db.flush()
    for addon_id in payload.addon_ids:
        addon = db.get(FoodAddon, addon_id)
        if addon:
            db.add(CartItemCustomization(cart_item_id=item.id, addon_id=addon.id))
    db.commit()
    return cart_payload(db, user)


@router.patch("/cart/items/{item_id}")
def update_cart_item(item_id: UUID, payload: CartQtyIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    cart = load_cart(db, user.id)
    item = db.get(CartItem, item_id)
    if not item or item.cart_id != cart.id:
        raise HTTPException(404, "Cart item not found")
    if payload.quantity == 0:
        db.delete(item)
    else:
        item.quantity = payload.quantity
        if payload.special_instructions is not None:
            item.special_instructions = payload.special_instructions
    db.flush()
    if not cart.items:
        cart.restaurant_id = None
        cart.coupon_id = None
    db.commit()
    return cart_payload(db, user)


@router.delete("/cart/items/{item_id}")
def remove_cart_item(item_id: UUID, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    return update_cart_item(item_id, CartQtyIn(quantity=0), user, db)


@router.post("/cart/instructions")
def set_cart_instructions(payload: CartInstructionsIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    cart = load_cart(db, user.id)
    cart.special_instructions = payload.special_instructions
    db.commit()
    return cart_payload(db, user)


@router.post("/cart/coupon")
def apply_coupon(payload: CouponIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    cart = load_cart(db, user.id)
    coupon = db.query(Coupon).filter(Coupon.code == payload.code.upper(), Coupon.deleted_at.is_(None)).first()
    if not coupon:
        raise HTTPException(404, "Coupon not found")
    cart.coupon_id = coupon.id
    price_cart(db, cart, user.id)
    db.commit()
    return cart_payload(db, user)


@router.delete("/cart/coupon")
def remove_coupon(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    cart = load_cart(db, user.id)
    cart.coupon_id = None
    db.commit()
    return cart_payload(db, user)


@router.post("/checkout")
def checkout(payload: CheckoutIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    address = db.get(CustomerAddress, payload.address_id)
    if not address or address.user_id != user.id:
        raise HTTPException(400, "Invalid address")
    order, checkout_info = place_order(
        db, user, payload.address_id, payload.payment_method, payload.delivery_instructions, payload.tip_amount
    )
    db.commit()
    order = db.query(Order).options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address)).filter(Order.id == order.id).one()
    payment = db.query(Payment).filter(Payment.order_id == order.id).order_by(Payment.created_at.desc()).first()
    return {"order": order_out(order), "payment": checkout_info, "payment_id": str(payment.id) if payment else None}


@router.post("/payments/verify")
def verify(payload: VerifyPayIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    # Frontend success is ignored. Only server-side signature + provider status can mark paid.
    payment = db.get(Payment, payload.payment_id)
    if not payment or payment.user_id != user.id:
        raise HTTPException(404, "Payment not found")
    order = db.get(Order, payment.order_id)
    try:
        verify_payment(db, payment, payload.provider_payment_id, payload.signature)
        confirm_paid_order(db, order, user.id)
        db.commit()
    except HTTPException:
        fail_payment(db, order, "Payment verification failed")
        db.commit()
        raise
    order = db.query(Order).options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address)).filter(Order.id == order.id).one()
    return {"verified": True, "order": order_out(order), "ignored_frontend_success": payload.frontend_success}


@router.post("/payments/{payment_id}/local-complete")
def local_complete(payment_id: UUID, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    from app.core.config import settings

    payment = db.get(Payment, payment_id)
    if not payment or payment.user_id != user.id:
        raise HTTPException(404, "Payment not found")
    if payment.provider != "local_dev" or not settings.local_dev_fallback:
        raise HTTPException(400, "Local payment fallback is not available")
    signed = local_dev_complete(payment)
    order = db.get(Order, payment.order_id)
    verify_payment(db, payment, signed["provider_payment_id"], signed["signature"])
    confirm_paid_order(db, order, user.id)
    db.commit()
    order = db.query(Order).options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address)).filter(Order.id == order.id).one()
    return {
        "verified": True,
        "fallback": True,
        "label": "LOCAL/DEV payment fallback — server signed and verified this payment",
        "order": order_out(order),
    }


@router.get("/orders")
def my_orders(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    from app.services.metrics import reconcile_cod_payments

    reconcile_cod_payments(db)
    orders = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address))
        .filter(Order.customer_id == user.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return [order_out(o) for o in orders]


@router.get("/orders/{order_id}")
def order_detail(order_id: UUID, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    from app.services.metrics import reconcile_cod_payments

    reconcile_cod_payments(db)
    order = (
        db.query(Order)
        .options(
            joinedload(Order.items),
            joinedload(Order.status_history),
            joinedload(Order.restaurant),
            joinedload(Order.address),
        )
        .filter(Order.id == order_id, Order.customer_id == user.id)
        .first()
    )
    if not order:
        raise HTTPException(404, "Order not found")
    from app.models import DeliveryAssignment, DeliveryPartner

    assignment = db.query(DeliveryAssignment).filter(DeliveryAssignment.order_id == order.id).first()
    partner = (
        db.query(DeliveryPartner).options(joinedload(DeliveryPartner.user)).filter(DeliveryPartner.id == assignment.partner_id).first()
        if assignment and assignment.partner_id
        else None
    )
    partner_user = partner.user if partner else None
    extra = {
        "restaurant_phone": order.restaurant.phone if order.restaurant else None,
        "restaurant_address": order.restaurant.address_line if order.restaurant else None,
        "restaurant_lat": str(order.restaurant.lat) if order.restaurant else None,
        "restaurant_lng": str(order.restaurant.lng) if order.restaurant else None,
        "assignment_status": assignment.status if assignment else None,
        "partner": {
            "name": partner_user.full_name if partner_user else None,
            "phone": partner_user.phone if partner_user else None,
            "lat": str(partner.current_lat) if partner and partner.current_lat else None,
            "lng": str(partner.current_lng) if partner and partner.current_lng else None,
            "vehicle_type": partner.vehicle_type if partner else None,
            "vehicle_number": partner.vehicle_number if partner else None,
        }
        if partner
        else None,
    }
    return order_out(order, extra)


@router.post("/orders/{order_id}/cancel")
def cancel(order_id: UUID, reason: str = "Cancelled by customer", user: User = Depends(customer_only), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order or order.customer_id != user.id:
        raise HTTPException(404, "Order not found")
    cancel_order(db, order, user.id, reason)
    db.commit()
    return {"cancelled": True}


@router.post("/orders/{order_id}/reorder")
def reorder(order_id: UUID, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    order = db.query(Order).options(joinedload(Order.items)).filter(Order.id == order_id, Order.customer_id == user.id).first()
    if not order:
        raise HTTPException(404, "Order not found")
    cart = load_cart(db, user.id)
    for item in list(cart.items):
        db.delete(item)
    db.flush()
    cart.restaurant_id = order.restaurant_id
    for oi in order.items:
        db.add(CartItem(cart_id=cart.id, food_item_id=oi.food_item_id, quantity=oi.quantity, special_instructions=oi.special_instructions))
    db.commit()
    return cart_payload(db, user)


@router.get("/payments/history")
def payment_history(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    from app.services.metrics import reconcile_cod_payments

    reconcile_cod_payments(db)
    rows = db.query(Payment).filter(Payment.user_id == user.id).order_by(Payment.created_at.desc()).all()
    return [
        {
            "id": str(p.id),
            "order_id": str(p.order_id),
            "provider": p.provider,
            "method": p.method,
            "amount": str(p.amount),
            "status": p.status,
            "created_at": p.created_at.isoformat(),
        }
        for p in rows
    ]


@router.get("/wishlist")
def get_wishlist(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    wl = db.query(Wishlist).options(joinedload(Wishlist.items)).filter(Wishlist.user_id == user.id).first()
    if not wl:
        wl = Wishlist(user_id=user.id)
        db.add(wl)
        db.commit()
        db.refresh(wl)
    restaurants = []
    foods = []
    for item in wl.items:
        if item.restaurant_id and not item.food_item_id:
            restaurant = db.get(RestaurantProfile, item.restaurant_id)
            restaurants.append({"id": str(item.restaurant_id), "name": restaurant.name if restaurant else str(item.restaurant_id)})
        if item.food_item_id:
            food = db.get(FoodItem, item.food_item_id)
            foods.append({"id": str(item.food_item_id), "name": food.name if food else str(item.food_item_id)})
    return {"restaurants": restaurants, "food_items": foods}


@router.post("/wishlist")
def add_wishlist(restaurant_id: UUID | None = None, food_item_id: UUID | None = None, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    wl = db.query(Wishlist).filter(Wishlist.user_id == user.id).first()
    if not wl:
        wl = Wishlist(user_id=user.id)
        db.add(wl)
        db.flush()
    existing = (
        db.query(WishlistItem)
        .filter(
            WishlistItem.wishlist_id == wl.id,
            WishlistItem.restaurant_id == restaurant_id,
            WishlistItem.food_item_id == food_item_id,
        )
        .first()
    )
    if not existing:
        db.add(WishlistItem(wishlist_id=wl.id, restaurant_id=restaurant_id, food_item_id=food_item_id))
        db.commit()
    return {"saved": True}


@router.post("/reviews")
def create_review(payload: ReviewIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    order = db.get(Order, payload.order_id)
    if not order or order.customer_id != user.id or order.status != "delivered":
        raise HTTPException(400, "You can review only delivered orders")
    db.add(RestaurantReview(restaurant_id=order.restaurant_id, customer_id=user.id, order_id=order.id, rating=payload.rating, comment=payload.comment))
    restaurant = db.get(RestaurantProfile, order.restaurant_id)
    total = restaurant.avg_rating * restaurant.rating_count + payload.rating
    restaurant.rating_count += 1
    restaurant.avg_rating = (total / restaurant.rating_count).quantize(Decimal("0.01"))
    for fr in payload.food_ratings:
        db.add(
            FoodReview(
                food_item_id=UUID(fr["food_item_id"]),
                customer_id=user.id,
                order_id=order.id,
                rating=int(fr["rating"]),
                comment=fr.get("comment"),
            )
        )
    db.commit()
    return {"reviewed": True}


@router.get("/notifications")
def notifications(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    rows = db.query(Notification).filter(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(50).all()
    return [{"id": str(n.id), "title": n.title, "body": n.body, "is_read": n.is_read, "created_at": n.created_at.isoformat()} for n in rows]


@router.post("/devices")
def register_device(payload: DeviceIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    existing = db.query(DeviceToken).filter(DeviceToken.token == payload.token).first()
    if not existing:
        db.add(DeviceToken(user_id=user.id, token=payload.token, platform=payload.platform))
        db.commit()
    return {"registered": True}


@router.get("/tickets")
def tickets(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    rows = db.query(SupportTicket).options(joinedload(SupportTicket.messages)).filter(SupportTicket.user_id == user.id).all()
    return [
        {
            "id": str(t.id),
            "subject": t.subject,
            "status": t.status,
            "messages": [{"body": m.body, "sender_id": str(m.sender_id), "created_at": m.created_at.isoformat()} for m in t.messages],
        }
        for t in rows
    ]


@router.post("/tickets")
def create_ticket(payload: TicketIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    ticket = SupportTicket(user_id=user.id, subject=payload.subject, order_id=payload.order_id)
    db.add(ticket)
    db.flush()
    db.add(SupportMessage(ticket_id=ticket.id, sender_id=user.id, body=payload.body))
    db.commit()
    return {"id": str(ticket.id)}


@router.post("/tickets/{ticket_id}/messages")
def add_message(ticket_id: UUID, payload: MessageIn, user: User = Depends(customer_only), db: Session = Depends(get_db)):
    ticket = db.get(SupportTicket, ticket_id)
    if not ticket or ticket.user_id != user.id:
        raise HTTPException(404, "Ticket not found")
    db.add(SupportMessage(ticket_id=ticket.id, sender_id=user.id, body=payload.body))
    db.commit()
    return {"sent": True}


@router.get("/coupons")
def my_coupons(user: User = Depends(customer_only), db: Session = Depends(get_db)):
    rows = db.query(Coupon).filter(Coupon.is_active.is_(True), Coupon.deleted_at.is_(None)).all()
    return [
        {
            "code": c.code,
            "description": c.description,
            "discount_type": c.discount_type,
            "discount_value": str(c.discount_value),
            "min_order_value": str(c.min_order_value),
        }
        for c in rows
    ]

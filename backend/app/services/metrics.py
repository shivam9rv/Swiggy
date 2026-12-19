from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import Order, RestaurantProfile
from app.services.helpers import money


def delivered_orders(db: Session) -> list[Order]:
    return db.query(Order).filter(Order.status == "delivered").all()


def commission_for(order: Order, restaurant: RestaurantProfile | None) -> Decimal:
    pct = restaurant.commission_percent if restaurant and restaurant.commission_percent is not None else Decimal("18.00")
    return money(order.subtotal * pct / Decimal("100"))


def platform_snapshot(db: Session) -> dict[str, str]:
    orders = delivered_orders(db)
    restaurants = {r.id: r for r in db.query(RestaurantProfile).all()}
    gmv = sum((o.total_amount for o in orders), Decimal("0.00"))
    commissions = sum((commission_for(o, restaurants.get(o.restaurant_id)) for o in orders), Decimal("0.00"))
    platform_fees = sum((o.platform_fee for o in orders), Decimal("0.00"))
    delivery_charges = sum((o.delivery_fee for o in orders), Decimal("0.00"))
    tax = sum((o.tax_amount for o in orders), Decimal("0.00"))
    platform_revenue = money(commissions + platform_fees)
    return {
        "gmv": str(money(gmv)),
        "platform_revenue": str(platform_revenue),
        "restaurant_commissions": str(money(commissions)),
        "platform_fees": str(money(platform_fees)),
        "delivery_charges": str(money(delivery_charges)),
        "tax": str(money(tax)),
        "delivered_orders": str(len(orders)),
    }


def reconcile_cod_payments(db: Session) -> int:
    from app.models import Payment

    updated = 0
    orders = db.query(Order).filter(Order.status == "delivered", Order.payment_method == "cod", Order.payment_status != "paid").all()
    for order in orders:
        order.payment_status = "paid"
        for payment in db.query(Payment).filter(Payment.order_id == order.id).all():
            payment.status = "paid"
        updated += 1
    if updated:
        db.commit()
    return updated

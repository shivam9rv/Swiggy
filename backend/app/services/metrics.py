from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models import DeliveryAssignment, DeliveryPartnerPayout, Order, RestaurantProfile, RestaurantSettlement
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


def _assignment_payout(assignment: DeliveryAssignment) -> Decimal:
    return money(assignment.earnings_amount + assignment.incentive_amount + assignment.tip_amount - assignment.penalty_amount)


def ensure_finance_records(db: Session) -> None:
    now = datetime.now(timezone.utc)
    restaurants = {r.id: r for r in db.query(RestaurantProfile).all()}
    delivered = delivered_orders(db)
    by_restaurant: dict = {}
    for order in delivered:
        by_restaurant.setdefault(order.restaurant_id, []).append(order)

    for restaurant_id, orders in by_restaurant.items():
        restaurant = restaurants.get(restaurant_id)
        existing = db.query(RestaurantSettlement).filter(RestaurantSettlement.restaurant_id == restaurant_id).all()
        paid_gross = sum((s.gross_sales for s in existing if s.status == "paid"), Decimal("0.00"))
        pending = next((s for s in existing if s.status == "pending"), None)
        total_gross = sum((o.subtotal for o in orders), Decimal("0.00"))
        remaining = money(total_gross - paid_gross)
        if remaining <= 0:
            continue
        tax_total = sum((o.tax_amount for o in orders), Decimal("0.00"))
        tax = money(tax_total * remaining / total_gross) if total_gross else Decimal("0.00")
        pct = restaurant.commission_percent if restaurant and restaurant.commission_percent is not None else Decimal("18.00")
        commission = money(remaining * pct / Decimal("100"))
        period_start = min((o.delivered_at or o.created_at or now) for o in orders)
        if pending:
            pending.gross_sales = remaining
            pending.commission_amount = commission
            pending.tax_amount = tax
            pending.net_payout = money(remaining - commission)
            pending.period_end = now
        else:
            db.add(
                RestaurantSettlement(
                    restaurant_id=restaurant_id,
                    period_start=period_start,
                    period_end=now,
                    gross_sales=remaining,
                    commission_amount=commission,
                    tax_amount=tax,
                    net_payout=money(remaining - commission),
                    status="pending",
                )
            )

    delivered_assignments = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.status == "delivered", DeliveryAssignment.partner_id.isnot(None))
        .all()
    )
    by_partner: dict = {}
    for assignment in delivered_assignments:
        by_partner.setdefault(assignment.partner_id, []).append(assignment)

    for partner_id, assignments in by_partner.items():
        existing = db.query(DeliveryPartnerPayout).filter(DeliveryPartnerPayout.partner_id == partner_id).all()
        paid_amount = sum((p.amount for p in existing if p.status == "paid"), Decimal("0.00"))
        pending = next((p for p in existing if p.status == "pending"), None)
        total = sum((_assignment_payout(a) for a in assignments), Decimal("0.00"))
        remaining = money(total - paid_amount)
        if remaining <= 0:
            continue
        period_start = min((a.created_at or now) for a in assignments)
        if pending:
            pending.amount = remaining
            pending.period_end = now
        else:
            db.add(
                DeliveryPartnerPayout(
                    partner_id=partner_id,
                    amount=remaining,
                    status="pending",
                    period_start=period_start,
                    period_end=now,
                )
            )
    db.commit()


def pay_pending_settlements(db: Session) -> int:
    ensure_finance_records(db)
    now = datetime.now(timezone.utc)
    paid = 0
    for settlement in db.query(RestaurantSettlement).filter(RestaurantSettlement.status == "pending").all():
        settlement.status = "paid"
        settlement.paid_at = now
        paid += 1
    db.commit()
    return paid


def pay_pending_payouts(db: Session) -> int:
    ensure_finance_records(db)
    now = datetime.now(timezone.utc)
    paid = 0
    for payout in db.query(DeliveryPartnerPayout).filter(DeliveryPartnerPayout.status == "pending").all():
        payout.status = "paid"
        payout.paid_at = now
        paid += 1
    db.commit()
    return paid

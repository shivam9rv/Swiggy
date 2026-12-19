import csv
import io
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_admin_or_support, require_roles
from app.api.serializers import order_out, partner_out, restaurant_out, user_out
from app.db.session import get_db
from app.models import (
    City,
    CommissionRule,
    Coupon,
    CustomerProfile,
    DeliveryPartner,
    DeliveryPartnerPayout,
    Order,
    Payment,
    PlatformSetting,
    PromotionalBanner,
    ReferralCampaign,
    Refund,
    RestaurantProfile,
    RestaurantSettlement,
    ServiceArea,
    SupportMessage,
    SupportTicket,
    User,
    UserRole,
)
from app.services.helpers import audit, money
from app.services.payments import refund_payment

router = APIRouter(prefix="/admin", tags=["admin"])
admin_only = require_roles("admin")
staff = require_admin_or_support


class UserPatch(BaseModel):
    full_name: str | None = None
    is_suspended: bool | None = None


class CouponIn(BaseModel):
    code: str
    description: str | None = None
    discount_type: str
    discount_value: Decimal
    min_order_value: Decimal = Decimal("0.00")
    max_discount: Decimal | None = None


class BannerIn(BaseModel):
    title: str
    image_url: str
    link_url: str | None = None


class SettingIn(BaseModel):
    key: str
    value: str


class CityIn(BaseModel):
    name: str
    state: str
    center_lat: Decimal
    center_lng: Decimal
    radius_km: Decimal = Decimal("8.00")


class CommissionIn(BaseModel):
    restaurant_id: UUID
    commission_percent: Decimal


@router.get("/overview")
def overview(user: User = Depends(staff), db: Session = Depends(get_db)):
    orders = db.query(Order).all()
    paid = [o for o in orders if o.payment_status in {"paid", "cod_pending"} or o.status == "delivered"]
    gmv = sum((o.total_amount for o in paid), Decimal("0.00"))
    commissions = sum((o.subtotal * Decimal("0.18") for o in orders if o.status == "delivered"), Decimal("0.00"))
    return {
        "total_customers": db.query(CustomerProfile).count(),
        "total_restaurants": db.query(RestaurantProfile).count(),
        "total_delivery_partners": db.query(DeliveryPartner).count(),
        "total_orders": len(orders),
        "total_revenue": str(money(sum((o.platform_fee + o.delivery_fee for o in orders if o.status == "delivered"), Decimal("0.00")))),
        "gmv": str(money(gmv)),
        "platform_commissions": str(money(commissions)),
        "pending_orders": len([o for o in orders if o.status not in {"delivered", "cancelled", "rejected", "payment_failed"}]),
        "cancelled_orders": len([o for o in orders if o.status in {"cancelled", "rejected"}]),
        "refund_requests": db.query(Refund).filter(Refund.status == "pending").count(),
        "active_deliveries": len([o for o in orders if o.status in {"partner_assigned", "partner_at_restaurant", "picked_up", "out_for_delivery"}]),
    }


@router.get("/customers")
def customers(q: str | None = None, user: User = Depends(staff), db: Session = Depends(get_db)):
    query = db.query(User).options(joinedload(User.roles).joinedload(UserRole.role)).join(CustomerProfile, CustomerProfile.user_id == User.id)
    if q:
        query = query.filter(User.full_name.ilike(f"%{q}%") | User.email.ilike(f"%{q}%") | User.phone.ilike(f"%{q}%"))
    return [user_out(u) for u in query.all()]


@router.patch("/customers/{user_id}")
def edit_customer(user_id: UUID, payload: UserPatch, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if payload.full_name:
        target.full_name = payload.full_name
    if payload.is_suspended is not None:
        target.is_suspended = payload.is_suspended
    audit(db, user.id, "edit_customer", "user", str(user_id), payload.model_dump())
    db.commit()
    return user_out(target)


@router.get("/customers/{user_id}/orders")
def customer_orders(user_id: UUID, user: User = Depends(staff), db: Session = Depends(get_db)):
    orders = (
        db.query(Order)
        .options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address))
        .filter(Order.customer_id == user_id)
        .all()
    )
    return [order_out(o) for o in orders]


@router.get("/restaurants")
def restaurants(status: str | None = None, user: User = Depends(staff), db: Session = Depends(get_db)):
    q = db.query(RestaurantProfile).filter(RestaurantProfile.deleted_at.is_(None))
    if status:
        q = q.filter(RestaurantProfile.verification_status == status)
    return [restaurant_out(r) for r in q.all()]


@router.post("/restaurants/{restaurant_id}/approve")
def approve_restaurant(restaurant_id: UUID, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    r = db.get(RestaurantProfile, restaurant_id)
    r.verification_status = "approved"
    audit(db, user.id, "approve_restaurant", "restaurant", str(restaurant_id))
    db.commit()
    return restaurant_out(r)


@router.post("/restaurants/{restaurant_id}/reject")
def reject_restaurant(restaurant_id: UUID, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    r = db.get(RestaurantProfile, restaurant_id)
    r.verification_status = "rejected"
    db.commit()
    return restaurant_out(r)


@router.post("/restaurants/{restaurant_id}/suspend")
def suspend_restaurant(restaurant_id: UUID, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    r = db.get(RestaurantProfile, restaurant_id)
    r.verification_status = "suspended"
    r.is_accepting_orders = False
    db.commit()
    return restaurant_out(r)


@router.post("/restaurants/commission")
def set_commission(payload: CommissionIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    r = db.get(RestaurantProfile, payload.restaurant_id)
    r.commission_percent = payload.commission_percent
    db.add(CommissionRule(name=f"{r.name} commission", restaurant_id=r.id, percent=payload.commission_percent))
    db.commit()
    return restaurant_out(r)


@router.get("/partners")
def partners(user: User = Depends(staff), db: Session = Depends(get_db)):
    rows = db.query(DeliveryPartner).options(joinedload(DeliveryPartner.user)).all()
    return [partner_out(p) for p in rows]


@router.post("/partners/{partner_id}/approve")
def approve_partner(partner_id: UUID, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    p = db.get(DeliveryPartner, partner_id)
    p.approval_status = "approved"
    db.commit()
    return partner_out(p)


@router.post("/partners/{partner_id}/suspend")
def suspend_partner(partner_id: UUID, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    p = db.get(DeliveryPartner, partner_id)
    p.approval_status = "suspended"
    p.is_online = False
    db.commit()
    return partner_out(p)


@router.get("/orders")
def all_orders(status: str | None = None, q: str | None = None, user: User = Depends(staff), db: Session = Depends(get_db)):
    query = db.query(Order).options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address))
    if status:
        query = query.filter(Order.status == status)
    if q:
        query = query.filter(Order.order_number.ilike(f"%{q}%"))
    return [order_out(o) for o in query.order_by(Order.created_at.desc()).limit(200).all()]


@router.get("/orders/{order_id}/payments")
def order_payments(order_id: UUID, user: User = Depends(staff), db: Session = Depends(get_db)):
    rows = db.query(Payment).filter(Payment.order_id == order_id).all()
    return [{"id": str(p.id), "status": p.status, "provider": p.provider, "amount": str(p.amount), "method": p.method} for p in rows]


@router.post("/orders/{order_id}/refund")
def admin_refund(order_id: UUID, reason: str = "Admin refund", user: User = Depends(admin_only), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    payment = db.query(Payment).filter(Payment.order_id == order_id, Payment.status == "paid").first()
    if not payment:
        raise HTTPException(400, "No paid payment to refund")
    refund = refund_payment(db, payment, order.total_amount, reason)
    order.payment_status = "refunded"
    db.commit()
    return {"refund_id": str(refund.id), "status": refund.status}


@router.get("/finance")
def finance(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    orders = db.query(Order).filter(Order.status == "delivered").all()
    return {
        "platform_revenue": str(money(sum((o.platform_fee for o in orders), Decimal("0.00")))),
        "restaurant_commissions": str(money(sum((o.subtotal * Decimal("0.18") for o in orders), Decimal("0.00")))),
        "delivery_charges": str(money(sum((o.delivery_fee for o in orders), Decimal("0.00")))),
        "platform_fees": str(money(sum((o.platform_fee for o in orders), Decimal("0.00")))),
        "tax": str(money(sum((o.tax_amount for o in orders), Decimal("0.00")))),
        "settlements": [
            {"id": str(s.id), "status": s.status, "net_payout": str(s.net_payout)}
            for s in db.query(RestaurantSettlement).all()
        ],
        "payouts": [{"id": str(p.id), "status": p.status, "amount": str(p.amount)} for p in db.query(DeliveryPartnerPayout).all()],
        "refunds": [{"id": str(r.id), "status": r.status, "amount": str(r.amount)} for r in db.query(Refund).all()],
    }


@router.post("/settlements/run")
def run_settlements(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    created = 0
    for restaurant in db.query(RestaurantProfile).all():
        orders = db.query(Order).filter(Order.restaurant_id == restaurant.id, Order.status == "delivered").all()
        if not orders:
            continue
        gross = sum((o.subtotal for o in orders), Decimal("0.00"))
        pct = restaurant.commission_percent or Decimal("18.00")
        commission = money(gross * pct / Decimal("100"))
        tax = sum((o.tax_amount for o in orders), Decimal("0.00"))
        db.add(
            RestaurantSettlement(
                restaurant_id=restaurant.id,
                period_start=now,
                period_end=now,
                gross_sales=money(gross),
                commission_amount=commission,
                tax_amount=money(tax),
                net_payout=money(gross - commission),
                status="pending",
            )
        )
        created += 1
    db.commit()
    return {"created": created}


@router.post("/coupons")
def create_coupon(payload: CouponIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    coupon = Coupon(code=payload.code.upper(), **payload.model_dump(exclude={"code"}))
    db.add(coupon)
    db.commit()
    return {"id": str(coupon.id), "code": coupon.code}


@router.get("/coupons")
def list_coupons(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [{"id": str(c.id), "code": c.code, "is_active": c.is_active} for c in db.query(Coupon).all()]


@router.post("/banners")
def create_banner(payload: BannerIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    banner = PromotionalBanner(**payload.model_dump())
    db.add(banner)
    db.commit()
    return {"id": str(banner.id)}


@router.post("/restaurants/{restaurant_id}/feature")
def feature_restaurant(restaurant_id: UUID, featured: bool = True, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    r = db.get(RestaurantProfile, restaurant_id)
    r.is_featured = featured
    db.commit()
    return restaurant_out(r)


@router.post("/referrals")
def create_referral(name: str, reward_points: int = 50, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    campaign = ReferralCampaign(name=name, reward_points=reward_points)
    db.add(campaign)
    db.commit()
    return {"id": str(campaign.id)}


@router.get("/settings")
def get_settings_api(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    return {s.key: s.value for s in db.query(PlatformSetting).all()}


@router.post("/settings")
def set_setting(payload: SettingIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    row = db.query(PlatformSetting).filter(PlatformSetting.key == payload.key).first()
    if row:
        row.value = payload.value
    else:
        db.add(PlatformSetting(key=payload.key, value=payload.value))
    db.commit()
    return {"saved": True}


@router.post("/cities")
def create_city(payload: CityIn, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    city = City(name=payload.name, state=payload.state, center_lat=payload.center_lat, center_lng=payload.center_lng)
    db.add(city)
    db.flush()
    db.add(ServiceArea(city_id=city.id, name=f"{city.name} core", radius_km=payload.radius_km))
    db.commit()
    return {"id": str(city.id)}


@router.get("/tickets")
def tickets(user: User = Depends(staff), db: Session = Depends(get_db)):
    rows = db.query(SupportTicket).options(joinedload(SupportTicket.messages)).all()
    return [{"id": str(t.id), "subject": t.subject, "status": t.status, "user_id": str(t.user_id)} for t in rows]


@router.post("/tickets/{ticket_id}/reply")
def reply_ticket(ticket_id: UUID, body: str, user: User = Depends(staff), db: Session = Depends(get_db)):
    ticket = db.get(SupportTicket, ticket_id)
    db.add(SupportMessage(ticket_id=ticket.id, sender_id=user.id, body=body))
    ticket.status = "pending"
    db.commit()
    return {"sent": True}


@router.get("/reports/orders.csv")
def orders_csv(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["order_number", "status", "payment_status", "total"])
    for o in db.query(Order).all():
        writer.writerow([o.order_number, o.status, o.payment_status, o.total_amount])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=orders.csv"})


@router.get("/reports/orders.pdf")
def orders_pdf(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setFont("Helvetica-Bold", 14)
    c.drawString(40, 800, "PlateRoute order report")
    y = 770
    c.setFont("Helvetica", 10)
    for o in db.query(Order).order_by(Order.created_at.desc()).limit(40):
        c.drawString(40, y, f"{o.order_number}  {o.status}  {o.total_amount}")
        y -= 16
        if y < 40:
            c.showPage()
            y = 800
    c.save()
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/pdf", headers={"Content-Disposition": "attachment; filename=orders.pdf"})


@router.get("/analytics")
def analytics(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    orders = db.query(Order).all()
    return {
        "revenue_reports": str(money(sum((o.total_amount for o in orders if o.status == "delivered"), Decimal("0.00")))),
        "order_reports": len(orders),
        "customer_acquisition": db.query(CustomerProfile).count(),
        "restaurant_performance": db.query(RestaurantProfile).count(),
        "delivery_performance": db.query(DeliveryPartner).count(),
        "payment_reports": db.query(Payment).count(),
        "refund_reports": db.query(Refund).count(),
    }

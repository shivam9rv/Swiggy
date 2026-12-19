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
    DeliveryPartnerDocument,
    FoodItem,
    RestaurantDocument,
    RestaurantProfile,
    RestaurantSettlement,
    ServiceArea,
    SupportMessage,
    SupportTicket,
    User,
    UserRole,
)
from app.services.helpers import audit, money
from app.services.metrics import platform_snapshot, reconcile_cod_payments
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
    reconcile_cod_payments(db)
    orders = db.query(Order).all()
    snap = platform_snapshot(db)
    return {
        "total_customers": db.query(CustomerProfile).count(),
        "total_restaurants": db.query(RestaurantProfile).count(),
        "total_delivery_partners": db.query(DeliveryPartner).count(),
        "total_orders": len(orders),
        "total_revenue": snap["platform_revenue"],
        "gmv": snap["gmv"],
        "platform_commissions": snap["restaurant_commissions"],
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
    reconcile_cod_payments(db)
    query = db.query(Order).options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address))
    if status:
        query = query.filter(Order.status == status)
    if q:
        query = query.filter(Order.order_number.ilike(f"%{q}%"))
    return [order_out(o) for o in query.order_by(Order.created_at.desc()).limit(200).all()]


@router.get("/orders/{order_id}/payments")
def order_payments(order_id: UUID, user: User = Depends(staff), db: Session = Depends(get_db)):
    reconcile_cod_payments(db)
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
    reconcile_cod_payments(db)
    orders = db.query(Order).filter(Order.status == "delivered").all()
    snap = platform_snapshot(db)
    return {
        "platform_revenue": snap["platform_revenue"],
        "gmv": snap["gmv"],
        "restaurant_commissions": snap["restaurant_commissions"],
        "delivery_charges": snap["delivery_charges"],
        "platform_fees": snap["platform_fees"],
        "tax": snap["tax"],
        "settlements": [
            {
                "id": str(s.id),
                "restaurant_id": str(s.restaurant_id),
                "restaurant_name": (db.get(RestaurantProfile, s.restaurant_id).name if db.get(RestaurantProfile, s.restaurant_id) else None),
                "status": s.status,
                "gross_sales": str(s.gross_sales),
                "commission_amount": str(s.commission_amount),
                "net_payout": str(s.net_payout),
            }
            for s in db.query(RestaurantSettlement).all()
        ],
        "payouts": [
            {
                "id": str(p.id),
                "partner_id": str(p.partner_id),
                "status": p.status,
                "amount": str(p.amount),
            }
            for p in db.query(DeliveryPartnerPayout).all()
        ],
        "refunds": [{"id": str(r.id), "order_id": str(r.order_id), "status": r.status, "amount": str(r.amount), "reason": r.reason} for r in db.query(Refund).all()],
        "reconciliation": {
            "delivered_orders": len(orders),
            "paid_payments": db.query(Payment).filter(Payment.status == "paid").count(),
            "pending_refunds": db.query(Refund).filter(Refund.status == "pending").count(),
        },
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
    return [
        {
            "id": str(c.id),
            "code": c.code,
            "description": c.description,
            "discount_type": c.discount_type,
            "discount_value": str(c.discount_value),
            "is_active": c.is_active,
        }
        for c in db.query(Coupon).all()
    ]


@router.get("/banners")
def list_banners(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [
        {"id": str(b.id), "title": b.title, "image_url": b.image_url, "link_url": b.link_url, "is_active": b.is_active}
        for b in db.query(PromotionalBanner).filter(PromotionalBanner.deleted_at.is_(None)).all()
    ]


@router.get("/cities")
def list_admin_cities(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [
        {"id": str(c.id), "name": c.name, "state": c.state, "is_active": c.is_active}
        for c in db.query(City).filter(City.deleted_at.is_(None)).all()
    ]


@router.get("/referrals")
def list_referrals(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    return [{"id": str(r.id), "name": r.name, "reward_points": r.reward_points, "is_active": r.is_active} for r in db.query(ReferralCampaign).all()]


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
    return [
        {
            "id": str(t.id),
            "subject": t.subject,
            "status": t.status,
            "user_id": str(t.user_id),
            "messages": [{"body": m.body, "sender_id": str(m.sender_id), "created_at": m.created_at.isoformat() if m.created_at else None} for m in t.messages],
        }
        for t in rows
    ]


@router.post("/tickets/{ticket_id}/reply")
def reply_ticket(ticket_id: UUID, body: str, user: User = Depends(staff), db: Session = Depends(get_db)):
    ticket = db.get(SupportTicket, ticket_id)
    db.add(SupportMessage(ticket_id=ticket.id, sender_id=user.id, body=body))
    ticket.status = "pending"
    db.commit()
    return {"sent": True}


REPORT_TYPES = ("revenue", "orders", "customers", "restaurants", "delivery", "payments", "refunds")


def _report_table(kind: str, db: Session) -> tuple[list[str], list[list[str]]]:
    reconcile_cod_payments(db)
    snap = platform_snapshot(db)
    if kind == "revenue":
        return (
            ["metric", "amount"],
            [
                ["platform_revenue", snap["platform_revenue"]],
                ["gmv", snap["gmv"]],
                ["restaurant_commissions", snap["restaurant_commissions"]],
                ["platform_fees", snap["platform_fees"]],
                ["delivery_charges", snap["delivery_charges"]],
                ["tax", snap["tax"]],
                ["delivered_orders", snap["delivered_orders"]],
            ],
        )
    if kind == "orders":
        return (
            ["order_number", "status", "payment_status", "total"],
            [[o.order_number, o.status, o.payment_status, str(o.total_amount)] for o in db.query(Order).order_by(Order.created_at.desc()).all()],
        )
    if kind == "customers":
        rows = db.query(User).join(CustomerProfile, CustomerProfile.user_id == User.id).all()
        return (["name", "email", "phone", "suspended"], [[u.full_name, u.email or "", u.phone or "", str(u.is_suspended)] for u in rows])
    if kind == "restaurants":
        rows = db.query(RestaurantProfile).all()
        return (
            ["name", "status", "rating", "orders"],
            [[r.name, r.verification_status, str(r.avg_rating), str(db.query(Order).filter(Order.restaurant_id == r.id).count())] for r in rows],
        )
    if kind == "delivery":
        rows = db.query(DeliveryPartner).options(joinedload(DeliveryPartner.user)).all()
        return (
            ["name", "status", "online", "vehicle"],
            [[p.user.full_name if p.user else "", p.approval_status, str(p.is_online), p.vehicle_number or ""] for p in rows],
        )
    if kind == "payments":
        rows = db.query(Payment).all()
        return (["id", "order_id", "method", "status", "amount"], [[str(p.id), str(p.order_id), p.method, p.status, str(p.amount)] for p in rows])
    if kind == "refunds":
        rows = db.query(Refund).all()
        return (["id", "order_id", "status", "amount", "reason"], [[str(r.id), str(r.order_id), r.status, str(r.amount), r.reason or ""] for r in rows])
    raise HTTPException(404, "Unknown report type")


def _csv_response(kind: str, headers: list[str], rows: list[list[str]]):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    writer.writerows(rows)
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename={kind}.csv"})


def _pdf_response(kind: str, headers: list[str], rows: list[list[str]]):
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setFont("Helvetica-Bold", 14)
    c.drawString(40, 800, f"PlateRoute {kind} report")
    y = 770
    c.setFont("Helvetica", 9)
    c.drawString(40, y, " | ".join(headers)[:110])
    y -= 16
    for row in rows[:80]:
        c.drawString(40, y, " | ".join(row)[:110])
        y -= 14
        if y < 40:
            c.showPage()
            y = 800
            c.setFont("Helvetica", 9)
    c.save()
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/pdf", headers={"Content-Disposition": f"attachment; filename={kind}.pdf"})


@router.get("/reports/{kind}.csv")
def report_csv(kind: str, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    headers, rows = _report_table(kind, db)
    return _csv_response(kind, headers, rows)


@router.get("/reports/{kind}.pdf")
def report_pdf(kind: str, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    headers, rows = _report_table(kind, db)
    return _pdf_response(kind, headers, rows)


@router.get("/analytics")
def analytics(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    reconcile_cod_payments(db)
    orders = db.query(Order).all()
    snap = platform_snapshot(db)
    return {
        "revenue_reports": snap["platform_revenue"],
        "gmv": snap["gmv"],
        "platform_revenue": snap["platform_revenue"],
        "order_reports": len(orders),
        "customer_acquisition": db.query(CustomerProfile).count(),
        "restaurant_performance": db.query(RestaurantProfile).count(),
        "delivery_performance": db.query(DeliveryPartner).count(),
        "payment_reports": db.query(Payment).count(),
        "refund_reports": db.query(Refund).count(),
        "restaurants": [
            {"id": str(r.id), "name": r.name, "rating": str(r.avg_rating), "orders": db.query(Order).filter(Order.restaurant_id == r.id).count()}
            for r in db.query(RestaurantProfile).all()
        ],
        "partners": [
            {"id": str(p.id), "name": p.user.full_name if p.user else None, "status": p.approval_status, "online": p.is_online}
            for p in db.query(DeliveryPartner).options(joinedload(DeliveryPartner.user)).all()
        ],
    }


@router.get("/restaurants/{restaurant_id}/documents")
def restaurant_documents(restaurant_id: UUID, user: User = Depends(staff), db: Session = Depends(get_db)):
    rows = db.query(RestaurantDocument).filter(RestaurantDocument.restaurant_id == restaurant_id, RestaurantDocument.deleted_at.is_(None)).all()
    return [{"id": str(d.id), "doc_type": d.doc_type, "file_url": d.file_url, "status": d.status} for d in rows]


@router.post("/restaurants/documents/{doc_id}/verify")
def verify_restaurant_document(doc_id: UUID, approved: bool = True, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    doc = db.get(RestaurantDocument, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    doc.status = "approved" if approved else "rejected"
    db.commit()
    return {"id": str(doc.id), "status": doc.status}


@router.get("/partners/{partner_id}/documents")
def partner_documents(partner_id: UUID, user: User = Depends(staff), db: Session = Depends(get_db)):
    rows = db.query(DeliveryPartnerDocument).filter(DeliveryPartnerDocument.partner_id == partner_id, DeliveryPartnerDocument.deleted_at.is_(None)).all()
    return [{"id": str(d.id), "doc_type": d.doc_type, "file_url": d.file_url, "status": d.status} for d in rows]


@router.post("/partners/documents/{doc_id}/verify")
def verify_partner_document(doc_id: UUID, approved: bool = True, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    doc = db.get(DeliveryPartnerDocument, doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    doc.status = "approved" if approved else "rejected"
    db.commit()
    return {"id": str(doc.id), "status": doc.status}


@router.post("/payouts/run")
def run_payouts(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    from app.models import DeliveryAssignment

    created = 0
    now = datetime.now(timezone.utc)
    for partner in db.query(DeliveryPartner).all():
        assignments = (
            db.query(DeliveryAssignment)
            .filter(DeliveryAssignment.partner_id == partner.id, DeliveryAssignment.status == "delivered")
            .all()
        )
        amount = sum((a.earnings_amount + a.incentive_amount + a.tip_amount - a.penalty_amount for a in assignments), Decimal("0.00"))
        if amount <= 0:
            continue
        db.add(DeliveryPartnerPayout(partner_id=partner.id, amount=money(amount), status="pending", period_start=now, period_end=now))
        created += 1
    db.commit()
    return {"created": created}


@router.post("/food/{item_id}/feature")
def feature_food(item_id: UUID, featured: bool = True, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    item = db.get(FoodItem, item_id)
    if not item:
        raise HTTPException(404, "Item not found")
    item.is_featured = featured
    db.commit()
    return {"id": str(item.id), "is_featured": item.is_featured}


@router.get("/food")
def list_food(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    items = db.query(FoodItem).filter(FoodItem.deleted_at.is_(None)).order_by(FoodItem.name).limit(80).all()
    return [{"id": str(i.id), "name": i.name, "restaurant_id": str(i.restaurant_id), "is_featured": i.is_featured, "price": str(i.price)} for i in items]


@router.post("/orders/{order_id}/cancel")
def admin_cancel(order_id: UUID, reason: str = "Cancelled by admin", user: User = Depends(staff), db: Session = Depends(get_db)):
    from app.services.orders import cancel_order

    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Order not found")
    cancel_order(db, order, user.id, reason)
    db.commit()
    return {"status": order.status}

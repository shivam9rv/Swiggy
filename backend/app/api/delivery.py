import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.api.serializers import order_out, partner_out
from app.core.config import settings
from app.db.session import get_db
from app.models import DeliveryAssignment, DeliveryPartner, DeliveryPartnerDocument, DeliveryPartnerPayout, DeliveryTracking, Order, User
from app.services.helpers import assign_role, money
from app.services.metrics import ensure_finance_records
from app.services.notify import notify_user, publish_event
from app.services.orders import transition

router = APIRouter(prefix="/delivery", tags=["delivery"])
partner_only = require_roles("delivery_partner")


class PartnerRegisterIn(BaseModel):
    address: str
    vehicle_type: str
    vehicle_number: str | None = None
    license_number: str | None = None
    bank_account_name: str | None = None
    bank_account_number: str | None = None
    bank_ifsc: str | None = None
    city_id: UUID | None = None


class LocationIn(BaseModel):
    lat: Decimal
    lng: Decimal


def get_partner(db: Session, user: User) -> DeliveryPartner:
    partner = db.query(DeliveryPartner).options(joinedload(DeliveryPartner.user)).filter(DeliveryPartner.user_id == user.id).first()
    if not partner:
        raise HTTPException(404, "Delivery partner profile not found")
    return partner


@router.post("/register")
def register_partner(payload: PartnerRegisterIn, user: User = Depends(require_roles("delivery_partner", "customer")), db: Session = Depends(get_db)):
    if db.query(DeliveryPartner).filter(DeliveryPartner.user_id == user.id).first():
        raise HTTPException(400, "Already registered")
    assign_role(db, user, "delivery_partner")
    partner = DeliveryPartner(user_id=user.id, approval_status="pending", **payload.model_dump())
    db.add(partner)
    db.commit()
    db.refresh(partner)
    return partner_out(partner)


@router.get("/me")
def me(user: User = Depends(partner_only), db: Session = Depends(get_db)):
    return partner_out(get_partner(db, user))


@router.patch("/me")
def update_me(payload: PartnerRegisterIn, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(partner, key, value)
    db.commit()
    return partner_out(partner)


@router.get("/documents")
def list_docs(user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    rows = db.query(DeliveryPartnerDocument).filter(DeliveryPartnerDocument.partner_id == partner.id, DeliveryPartnerDocument.deleted_at.is_(None)).all()
    return [{"id": str(d.id), "doc_type": d.doc_type, "file_url": d.file_url, "status": d.status} for d in rows]


@router.post("/online")
def set_online(online: bool, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    if partner.approval_status != "approved":
        raise HTTPException(403, "Partner is not approved")
    partner.is_online = online
    db.commit()
    return {"is_online": partner.is_online}


@router.post("/documents")
async def upload_doc(doc_type: str, file: UploadFile = File(...), user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    os.makedirs(settings.upload_dir, exist_ok=True)
    ext = os.path.splitext(file.filename or "doc")[1]
    name = f"{uuid4().hex}{ext}"
    path = os.path.join(settings.upload_dir, name)
    with open(path, "wb") as f:
        f.write(await file.read())
    doc = DeliveryPartnerDocument(partner_id=partner.id, doc_type=doc_type, file_url=f"/uploads/{name}")
    db.add(doc)
    db.commit()
    return {"id": str(doc.id), "file_url": doc.file_url}


@router.get("/dashboard")
def dashboard(user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    assignments = db.query(DeliveryAssignment).filter(DeliveryAssignment.partner_id == partner.id).all()
    now = datetime.now(timezone.utc)

    def earnings_since(days: int) -> str:
        cutoff = now - timedelta(days=days)
        total = Decimal("0.00")
        for a in assignments:
            if a.status == "delivered" and a.accepted_at and a.accepted_at >= cutoff:
                total += a.earnings_amount + a.incentive_amount + a.tip_amount - a.penalty_amount
        return str(money(total))

    return {
        "is_online": partner.is_online,
        "approval_status": partner.approval_status,
        "available_requests": len([a for a in assignments if a.status == "offered"]),
        "active_deliveries": len([a for a in assignments if a.status in {"accepted", "at_restaurant", "picked_up", "out_for_delivery"}]),
        "completed_deliveries": len([a for a in assignments if a.status == "delivered"]),
        "daily_earnings": earnings_since(1),
        "weekly_earnings": earnings_since(7),
        "monthly_earnings": earnings_since(30),
    }


@router.get("/requests")
def requests(user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    rows = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.partner_id == partner.id, DeliveryAssignment.status.in_(["offered", "accepted", "at_restaurant", "picked_up", "out_for_delivery"]))
        .all()
    )
    result = []
    for a in rows:
        order = (
            db.query(Order)
            .options(joinedload(Order.items), joinedload(Order.status_history), joinedload(Order.restaurant), joinedload(Order.address), joinedload(Order.customer))
            .filter(Order.id == a.order_id)
            .first()
        )
        result.append(
            {
                "assignment_id": str(a.id),
                "status": a.status,
                "earnings_amount": str(a.earnings_amount),
                "order": order_out(
                    order,
                    {
                        "customer_name": order.customer.full_name if order.customer else None,
                        "customer_phone": order.customer.phone if order.customer else None,
                        "restaurant_lat": str(order.restaurant.lat) if order.restaurant else None,
                        "restaurant_lng": str(order.restaurant.lng) if order.restaurant else None,
                    },
                ),
            }
        )
    return result


def _assignment_for(db: Session, partner: DeliveryPartner, assignment_id: UUID) -> DeliveryAssignment:
    assignment = db.get(DeliveryAssignment, assignment_id)
    if not assignment or assignment.partner_id != partner.id:
        raise HTTPException(404, "Assignment not found")
    return assignment


@router.post("/assignments/{assignment_id}/accept")
def accept(assignment_id: UUID, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    assignment = _assignment_for(db, partner, assignment_id)
    order = db.get(Order, assignment.order_id)
    assignment.status = "accepted"
    assignment.accepted_at = datetime.now(timezone.utc)
    if order.status == "ready_for_pickup":
        transition(db, order, "partner_assigned", user.id, "Delivery partner assigned")
    notify_user(db, order.customer_id, "Partner assigned", f"A delivery partner is on the way for {order.order_number}")
    db.commit()
    return {"status": assignment.status}


@router.post("/assignments/{assignment_id}/reject")
def reject(assignment_id: UUID, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    assignment = _assignment_for(db, partner, assignment_id)
    assignment.status = "rejected"
    assignment.rejected_at = datetime.now(timezone.utc)
    assignment.partner_id = None
    db.commit()
    return {"status": "rejected"}


@router.post("/assignments/{assignment_id}/arrived")
def arrived(assignment_id: UUID, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    assignment = _assignment_for(db, partner, assignment_id)
    order = db.get(Order, assignment.order_id)
    assignment.status = "at_restaurant"
    transition(db, order, "partner_at_restaurant", user.id, "Partner reached restaurant")
    db.commit()
    return {"status": order.status}


@router.post("/assignments/{assignment_id}/pickup")
def pickup(assignment_id: UUID, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    assignment = _assignment_for(db, partner, assignment_id)
    order = db.get(Order, assignment.order_id)
    assignment.status = "picked_up"
    transition(db, order, "picked_up", user.id, "Order picked up")
    transition(db, order, "out_for_delivery", user.id, "Out for delivery")
    assignment.status = "out_for_delivery"
    notify_user(db, order.customer_id, "Out for delivery", f"Order {order.order_number} is on the way")
    db.commit()
    return {"status": order.status}


@router.post("/assignments/{assignment_id}/deliver")
def deliver(assignment_id: UUID, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    assignment = _assignment_for(db, partner, assignment_id)
    order = db.get(Order, assignment.order_id)
    assignment.status = "delivered"
    transition(db, order, "delivered", user.id, "Delivered")
    order.delivered_at = datetime.now(timezone.utc)
    if order.payment_method == "cod":
        order.payment_status = "paid"
        from app.models import Payment

        for payment in db.query(Payment).filter(Payment.order_id == order.id).all():
            payment.status = "paid"
    notify_user(db, order.customer_id, "Delivered", f"Order {order.order_number} was delivered")
    db.commit()
    ensure_finance_records(db)
    return {"status": order.status}


@router.post("/assignments/{assignment_id}/proof")
async def proof(assignment_id: UUID, file: UploadFile = File(...), user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    assignment = _assignment_for(db, partner, assignment_id)
    order = db.get(Order, assignment.order_id)
    os.makedirs(settings.upload_dir, exist_ok=True)
    name = f"{uuid4().hex}{os.path.splitext(file.filename or 'proof')[1]}"
    with open(os.path.join(settings.upload_dir, name), "wb") as f:
        f.write(await file.read())
    order.delivery_proof_url = f"/uploads/{name}"
    db.commit()
    return {"delivery_proof_url": order.delivery_proof_url}


@router.post("/location")
def update_location(payload: LocationIn, user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    partner.current_lat = payload.lat
    partner.current_lng = payload.lng
    active = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.partner_id == partner.id, DeliveryAssignment.status.in_(["accepted", "at_restaurant", "picked_up", "out_for_delivery"]))
        .all()
    )
    for assignment in active:
        db.add(DeliveryTracking(assignment_id=assignment.id, lat=payload.lat, lng=payload.lng))
        publish_event(
            f"order:{assignment.order_id}",
            {"type": "partner_location", "lat": str(payload.lat), "lng": str(payload.lng), "order_id": str(assignment.order_id)},
        )
    db.commit()
    return {"updated": True}


@router.get("/earnings")
def earnings(user: User = Depends(partner_only), db: Session = Depends(get_db)):
    partner = get_partner(db, user)
    ensure_finance_records(db)
    assignments = db.query(DeliveryAssignment).filter(DeliveryAssignment.partner_id == partner.id).all()
    payouts = db.query(DeliveryPartnerPayout).filter(DeliveryPartnerPayout.partner_id == partner.id).all()
    return {
        "deliveries": [
            {
                "assignment_id": str(a.id),
                "earnings": str(a.earnings_amount),
                "incentive": str(a.incentive_amount),
                "tip": str(a.tip_amount),
                "penalty": str(a.penalty_amount),
                "status": a.status,
            }
            for a in assignments
        ],
        "payouts": [{"id": str(p.id), "amount": str(p.amount), "status": p.status} for p in payouts],
    }

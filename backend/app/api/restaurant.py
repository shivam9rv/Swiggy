import csv
import io
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.api.serializers import food_out, order_out, restaurant_out
from app.core.config import settings
from app.db.session import get_db
from app.models import (
    FoodAddon,
    FoodCategory,
    FoodImage,
    FoodItem,
    FoodItemAddon,
    FoodVariant,
    Invoice,
    Order,
    OrderItem,
    RestaurantDocument,
    RestaurantProfile,
    RestaurantReview,
    RestaurantSettlement,
    User,
)
from app.services.helpers import assign_role, money, utcnow
from app.services.metrics import ensure_finance_records
from app.services.orders import offer_delivery, transition
from app.services.notify import notify_user

router = APIRouter(prefix="/restaurant", tags=["restaurant"])
owner_only = require_roles("restaurant")


class RestaurantRegisterIn(BaseModel):
    name: str
    phone: str
    address_line: str
    city_id: UUID
    lat: Decimal
    lng: Decimal
    description: str | None = None
    email: str | None = None


class RestaurantUpdateIn(BaseModel):
    name: str | None = None
    description: str | None = None
    phone: str | None = None
    address_line: str | None = None
    is_open: bool | None = None
    is_accepting_orders: bool | None = None
    temporarily_closed: bool | None = None
    opening_time: str | None = None
    closing_time: str | None = None
    cover_image_url: str | None = None
    logo_url: str | None = None


class CategoryIn(BaseModel):
    name: str


class FoodIn(BaseModel):
    name: str
    description: str | None = None
    price: Decimal
    discounted_price: Decimal | None = None
    is_veg: bool = True
    category_id: UUID | None = None
    allergens: str | None = None
    is_bestseller: bool = False
    image_url: str | None = None


class VariantIn(BaseModel):
    name: str
    price_delta: Decimal = Decimal("0.00")


class AddonIn(BaseModel):
    name: str
    price: Decimal
    food_item_id: UUID | None = None


class AcceptIn(BaseModel):
    prep_minutes: int = 25


def get_owned_restaurant(db: Session, user: User) -> RestaurantProfile:
    restaurant = db.query(RestaurantProfile).filter(RestaurantProfile.owner_user_id == user.id, RestaurantProfile.deleted_at.is_(None)).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant profile not found")
    return restaurant


@router.post("/register")
def register_restaurant(payload: RestaurantRegisterIn, user: User = Depends(require_roles("restaurant", "customer")), db: Session = Depends(get_db)):
    if db.query(RestaurantProfile).filter(RestaurantProfile.owner_user_id == user.id).first():
        raise HTTPException(400, "Restaurant already registered")
    assign_role(db, user, "restaurant")
    slug = payload.name.lower().replace(" ", "-") + "-" + str(user.id)[:8]
    restaurant = RestaurantProfile(
        owner_user_id=user.id,
        city_id=payload.city_id,
        name=payload.name,
        slug=slug,
        description=payload.description,
        phone=payload.phone,
        email=payload.email,
        address_line=payload.address_line,
        lat=payload.lat,
        lng=payload.lng,
        verification_status="pending",
    )
    db.add(restaurant)
    db.commit()
    db.refresh(restaurant)
    return restaurant_out(restaurant)


@router.get("/me")
def my_restaurant(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    return restaurant_out(get_owned_restaurant(db, user))


@router.patch("/me")
def update_restaurant(payload: RestaurantUpdateIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    data = payload.model_dump(exclude_unset=True)
    for key in ("opening_time", "closing_time"):
        if key in data and data[key]:
            from datetime import time

            h, m = data[key].split(":")[:2]
            data[key] = time(int(h), int(m))
    for k, v in data.items():
        setattr(restaurant, k, v)
    db.commit()
    return restaurant_out(restaurant)


@router.post("/documents")
async def upload_document(doc_type: str, file: UploadFile = File(...), user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    import os
    from uuid import uuid4

    os.makedirs(settings.upload_dir, exist_ok=True)
    ext = os.path.splitext(file.filename or "doc")[1]
    name = f"{uuid4().hex}{ext}"
    path = os.path.join(settings.upload_dir, name)
    content = await file.read()
    with open(path, "wb") as f:
        f.write(content)
    doc = RestaurantDocument(restaurant_id=restaurant.id, doc_type=doc_type, file_url=f"/uploads/{name}")
    db.add(doc)
    db.commit()
    return {"id": str(doc.id), "file_url": doc.file_url, "status": doc.status}


@router.get("/documents")
def list_documents(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    rows = db.query(RestaurantDocument).filter(RestaurantDocument.restaurant_id == restaurant.id, RestaurantDocument.deleted_at.is_(None)).all()
    return [{"id": str(d.id), "doc_type": d.doc_type, "file_url": d.file_url, "status": d.status} for d in rows]


@router.get("/dashboard")
def dashboard(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    orders = db.query(Order).filter(Order.restaurant_id == restaurant.id).all()
    today = datetime.now(timezone.utc).date()
    todays = [o for o in orders if o.created_at and o.created_at.date() == today]
    completed = [o for o in orders if o.status == "delivered"]
    revenue = sum((o.subtotal for o in completed), Decimal("0.00"))
    aov = money(revenue / len(completed)) if completed else money(0)
    by_day: dict[str, float] = {}
    for o in completed:
        key = o.created_at.date().isoformat()
        by_day[key] = by_day.get(key, 0) + float(o.subtotal)
    return {
        "total_orders": len(orders),
        "todays_orders": len(todays),
        "revenue": str(money(revenue)),
        "pending_orders": len([o for o in orders if o.status in {"restaurant_notified", "accepted", "preparing"}]),
        "completed_orders": len(completed),
        "cancelled_orders": len([o for o in orders if o.status in {"cancelled", "rejected"}]),
        "average_order_value": str(aov),
        "rating": str(restaurant.avg_rating),
        "revenue_chart": [{"date": k, "revenue": v} for k, v in sorted(by_day.items())],
    }


@router.get("/menu")
def menu(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    cats = db.query(FoodCategory).filter(FoodCategory.restaurant_id == restaurant.id, FoodCategory.deleted_at.is_(None)).all()
    items = (
        db.query(FoodItem)
        .options(joinedload(FoodItem.images), joinedload(FoodItem.variants), joinedload(FoodItem.addon_links).joinedload(FoodItemAddon.addon))
        .filter(FoodItem.restaurant_id == restaurant.id, FoodItem.deleted_at.is_(None))
        .all()
    )
    addons = db.query(FoodAddon).filter(FoodAddon.restaurant_id == restaurant.id, FoodAddon.deleted_at.is_(None)).all()
    return {
        "categories": [{"id": str(c.id), "name": c.name} for c in cats],
        "items": [food_out(i) for i in items],
        "addons": [{"id": str(a.id), "name": a.name, "price": str(a.price)} for a in addons],
    }


@router.post("/categories")
def add_category(payload: CategoryIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    cat = FoodCategory(restaurant_id=restaurant.id, name=payload.name)
    db.add(cat)
    db.commit()
    return {"id": str(cat.id), "name": cat.name}


@router.post("/items")
def add_item(payload: FoodIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    item = FoodItem(
        restaurant_id=restaurant.id,
        category_id=payload.category_id,
        name=payload.name,
        description=payload.description,
        price=payload.price,
        discounted_price=payload.discounted_price,
        is_veg=payload.is_veg,
        allergens=payload.allergens,
        is_bestseller=payload.is_bestseller,
    )
    db.add(item)
    db.flush()
    if payload.image_url:
        db.add(FoodImage(food_item_id=item.id, url=payload.image_url))
    db.commit()
    return {"id": str(item.id)}


@router.patch("/items/{item_id}")
def update_item(item_id: UUID, payload: FoodIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    item = db.get(FoodItem, item_id)
    if not item or item.restaurant_id != restaurant.id:
        raise HTTPException(404, "Item not found")
    item.name = payload.name
    item.description = payload.description
    item.price = payload.price
    item.discounted_price = payload.discounted_price
    item.is_veg = payload.is_veg
    item.allergens = payload.allergens
    item.is_bestseller = payload.is_bestseller
    item.category_id = payload.category_id
    db.commit()
    return {"updated": True}


@router.post("/items/{item_id}/availability")
def toggle_item(item_id: UUID, available: bool, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    item = db.get(FoodItem, item_id)
    if not item or item.restaurant_id != restaurant.id:
        raise HTTPException(404, "Item not found")
    item.is_available = available
    db.commit()
    return {"is_available": item.is_available}


@router.post("/items/{item_id}/variants")
def add_variant(item_id: UUID, payload: VariantIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    item = db.get(FoodItem, item_id)
    if not item or item.restaurant_id != restaurant.id:
        raise HTTPException(404, "Item not found")
    variant = FoodVariant(food_item_id=item.id, name=payload.name, price_delta=payload.price_delta)
    db.add(variant)
    db.commit()
    return {"id": str(variant.id)}


@router.post("/addons")
def add_addon(payload: AddonIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    addon = FoodAddon(restaurant_id=restaurant.id, name=payload.name, price=payload.price)
    db.add(addon)
    db.flush()
    if payload.food_item_id:
        db.add(FoodItemAddon(food_item_id=payload.food_item_id, addon_id=addon.id))
    db.commit()
    return {"id": str(addon.id)}


@router.get("/orders")
def restaurant_orders(status: str | None = None, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    q = (
        db.query(Order)
        .options(
            joinedload(Order.items).joinedload(OrderItem.customizations),
            joinedload(Order.status_history),
            joinedload(Order.restaurant),
            joinedload(Order.address),
            joinedload(Order.customer),
        )
        .filter(Order.restaurant_id == restaurant.id)
        .order_by(Order.created_at.desc())
    )
    if status:
        q = q.filter(Order.status == status)
    return [order_out(o, {"customer_name": o.customer.full_name if o.customer else None, "customer_phone": o.customer.phone if o.customer else None}) for o in q.all()]


@router.post("/orders/{order_id}/accept")
def accept_order(order_id: UUID, payload: AcceptIn, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    order = db.get(Order, order_id)
    if not order or order.restaurant_id != restaurant.id:
        raise HTTPException(404, "Order not found")
    transition(db, order, "accepted", user.id, f"Accepted, prep {payload.prep_minutes} min")
    order.prep_minutes = payload.prep_minutes
    notify_user(db, order.customer_id, "Restaurant accepted", f"{restaurant.name} accepted order {order.order_number}")
    db.commit()
    return {"status": order.status}


@router.post("/orders/{order_id}/reject")
def reject_order(order_id: UUID, reason: str = "Rejected by restaurant", user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    order = db.get(Order, order_id)
    if not order or order.restaurant_id != restaurant.id:
        raise HTTPException(404, "Order not found")
    transition(db, order, "rejected", user.id, reason)
    order.cancellation_reason = reason
    if order.payment_status == "paid":
        from app.models import Payment
        from app.services.payments import refund_payment

        payment = db.query(Payment).filter(Payment.order_id == order.id, Payment.status == "paid").first()
        if payment:
            refund_payment(db, payment, order.total_amount, reason)
            order.payment_status = "refunded"
    notify_user(db, order.customer_id, "Order rejected", f"Order {order.order_number} was rejected")
    db.commit()
    return {"status": order.status}


@router.post("/orders/{order_id}/preparing")
def preparing(order_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    order = db.get(Order, order_id)
    if not order or order.restaurant_id != restaurant.id:
        raise HTTPException(404, "Order not found")
    transition(db, order, "preparing", user.id, "Preparation started")
    db.commit()
    return {"status": order.status}


@router.post("/orders/{order_id}/ready")
def ready(order_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    order = db.get(Order, order_id)
    if not order or order.restaurant_id != restaurant.id:
        raise HTTPException(404, "Order not found")
    transition(db, order, "ready_for_pickup", user.id, "Ready for pickup")
    offer_delivery(db, order)
    db.commit()
    return {"status": order.status}


@router.get("/finance")
def finance(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    ensure_finance_records(db)
    completed = db.query(Order).filter(Order.restaurant_id == restaurant.id, Order.status == "delivered").all()
    sales = sum((o.subtotal for o in completed), Decimal("0.00"))
    commission_pct = restaurant.commission_percent or Decimal("18.00")
    commission = money(sales * commission_pct / Decimal("100"))
    tax = sum((o.tax_amount for o in completed), Decimal("0.00"))
    settlements = db.query(RestaurantSettlement).filter(RestaurantSettlement.restaurant_id == restaurant.id).all()
    return {
        "total_sales": str(money(sales)),
        "commission_deductions": str(commission),
        "taxes": str(money(tax)),
        "settlements": [
            {
                "id": str(s.id),
                "gross_sales": str(s.gross_sales),
                "commission_amount": str(s.commission_amount),
                "net_payout": str(s.net_payout),
                "status": s.status,
            }
            for s in settlements
        ],
        "pending_settlements": [str(s.id) for s in settlements if s.status == "pending"],
        "transactions": [{"order_number": o.order_number, "amount": str(o.subtotal), "status": o.status} for o in completed],
    }


@router.get("/finance/report.csv")
def finance_csv(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    orders = db.query(Order).filter(Order.restaurant_id == restaurant.id).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["order_number", "status", "subtotal", "tax", "total"])
    for o in orders:
        writer.writerow([o.order_number, o.status, o.subtotal, o.tax_amount, o.total_amount])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=restaurant-report.csv"})


@router.get("/invoices/{order_id}")
def invoice(order_id: UUID, user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    order = db.get(Order, order_id)
    if not order or order.restaurant_id != restaurant.id:
        raise HTTPException(404, "Order not found")
    inv = db.query(Invoice).filter(Invoice.order_id == order.id).first()
    if not inv:
        inv = Invoice(order_id=order.id, restaurant_id=restaurant.id, invoice_number=f"INV-{order.order_number}", amount=order.total_amount)
        db.add(inv)
        db.commit()
    return {"invoice_number": inv.invoice_number, "amount": str(inv.amount), "order_number": order.order_number}


@router.get("/analytics")
def analytics(user: User = Depends(owner_only), db: Session = Depends(get_db)):
    restaurant = get_owned_restaurant(db, user)
    orders = db.query(Order).options(joinedload(Order.items)).filter(Order.restaurant_id == restaurant.id).all()
    now = datetime.now(timezone.utc)
    delivered = [o for o in orders if o.status == "delivered"]

    def sales_since(days: int) -> str:
        cutoff = now - timedelta(days=days)
        return str(money(sum((o.subtotal for o in delivered if o.created_at and o.created_at >= cutoff), Decimal("0.00"))))

    item_counts: dict[str, int] = {}
    hours: dict[int, int] = {}
    for o in orders:
        if o.created_at:
            hours[o.created_at.hour] = hours.get(o.created_at.hour, 0) + 1
        for item in o.items:
            item_counts[item.name] = item_counts.get(item.name, 0) + item.quantity
    ranked = sorted(item_counts.items(), key=lambda x: x[1], reverse=True)
    reviews = db.query(RestaurantReview).filter(RestaurantReview.restaurant_id == restaurant.id).all()
    return {
        "daily_sales": sales_since(1),
        "weekly_sales": sales_since(7),
        "monthly_sales": sales_since(30),
        "bestsellers": [{"name": n, "qty": q} for n, q in ranked[:5]],
        "low_performing": [{"name": n, "qty": q} for n, q in list(reversed(ranked))[:5] if n not in {x[0] for x in ranked[:5]}],
        "peak_hours": [{"hour": h, "orders": c} for h, c in sorted(hours.items())],
        "feedback": [{"rating": r.rating, "comment": r.comment} for r in reviews[:20]],
        "cancellations": len([o for o in orders if o.status in {"cancelled", "rejected"}]),
    }

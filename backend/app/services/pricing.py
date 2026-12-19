from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from app.models import Cart, CartItem, Coupon, CouponRedemption, FoodAddon, FoodItem, FoodVariant, RestaurantProfile
from app.services.helpers import money, setting_decimal


def item_unit_price(item: FoodItem, variant: FoodVariant | None, addons: list[FoodAddon]) -> Decimal:
    base = item.discounted_price if item.discounted_price is not None else item.price
    total = money(base)
    if variant:
        total += money(variant.price_delta)
    for addon in addons:
        total += money(addon.price)
    return money(total)


def coupon_discount(db: Session, coupon: Coupon | None, user_id: UUID, restaurant_id: UUID, subtotal: Decimal) -> Decimal:
    if not coupon or not coupon.is_active or coupon.deleted_at is not None:
        return money(0)
    now = datetime.now(timezone.utc)
    if coupon.starts_at and coupon.starts_at > now:
        raise HTTPException(400, "Coupon is not active yet")
    if coupon.ends_at and coupon.ends_at < now:
        raise HTTPException(400, "Coupon has expired")
    if coupon.restaurant_id and coupon.restaurant_id != restaurant_id:
        raise HTTPException(400, "Coupon is not valid for this restaurant")
    if subtotal < money(coupon.min_order_value):
        raise HTTPException(400, "Order does not meet coupon minimum")
    used = db.query(CouponRedemption).filter(CouponRedemption.coupon_id == coupon.id, CouponRedemption.user_id == user_id).count()
    if used >= coupon.per_user_limit:
        raise HTTPException(400, "Coupon already used")
    if coupon.usage_limit is not None:
        total_used = db.query(CouponRedemption).filter(CouponRedemption.coupon_id == coupon.id).count()
        if total_used >= coupon.usage_limit:
            raise HTTPException(400, "Coupon usage limit reached")
    if coupon.discount_type == "percent":
        discount = money(subtotal * money(coupon.discount_value) / Decimal("100"))
        if coupon.max_discount is not None:
            discount = min(discount, money(coupon.max_discount))
    else:
        discount = money(coupon.discount_value)
    return min(discount, subtotal)


def price_cart(db: Session, cart: Cart, user_id: UUID) -> dict:
    if not cart.restaurant_id or not cart.items:
        return {
            "subtotal": money(0),
            "tax_amount": money(0),
            "delivery_fee": money(0),
            "platform_fee": money(0),
            "discount_amount": money(0),
            "total_amount": money(0),
            "lines": [],
        }
    restaurant = db.get(RestaurantProfile, cart.restaurant_id)
    if not restaurant:
        raise HTTPException(400, "Restaurant missing")
    lines = []
    subtotal = money(0)
    for item in cart.items:
        food = db.get(FoodItem, item.food_item_id)
        if not food or not food.is_available or food.deleted_at is not None:
            raise HTTPException(400, f"Item unavailable: {item.food_item_id}")
        variant = db.get(FoodVariant, item.variant_id) if item.variant_id else None
        addons = []
        for custom in item.customizations:
            addon = db.get(FoodAddon, custom.addon_id)
            if addon:
                addons.append(addon)
        unit = item_unit_price(food, variant, addons)
        line_total = money(unit * item.quantity)
        subtotal += line_total
        lines.append(
            {
                "cart_item_id": str(item.id),
                "food_item_id": str(food.id),
                "name": food.name,
                "quantity": item.quantity,
                "unit_price": str(unit),
                "line_total": str(line_total),
                "variant_name": variant.name if variant else None,
                "addons": [{"id": str(a.id), "name": a.name, "price": str(a.price)} for a in addons],
                "special_instructions": item.special_instructions,
                "is_veg": food.is_veg,
            }
        )
    coupon = db.get(Coupon, cart.coupon_id) if cart.coupon_id else None
    discount = coupon_discount(db, coupon, user_id, restaurant.id, subtotal) if coupon else money(0)
    taxable = max(subtotal - discount, money(0))
    tax_rate = setting_decimal(db, "tax_percent", "5.00")
    tax_amount = money(taxable * tax_rate / Decimal("100"))
    delivery_fee = money(restaurant.delivery_fee or setting_decimal(db, "delivery_fee", "29.00"))
    platform_fee = setting_decimal(db, "platform_fee", "6.00")
    total = money(taxable + tax_amount + delivery_fee + platform_fee)
    return {
        "subtotal": subtotal,
        "tax_amount": tax_amount,
        "delivery_fee": delivery_fee,
        "platform_fee": platform_fee,
        "discount_amount": discount,
        "total_amount": total,
        "min_order_value": money(restaurant.min_order_value),
        "lines": lines,
        "coupon_code": coupon.code if coupon else None,
        "restaurant_id": str(restaurant.id),
        "restaurant_name": restaurant.name,
    }


def load_cart(db: Session, user_id: UUID) -> Cart:
    cart = (
        db.query(Cart)
        .options(joinedload(Cart.items).joinedload(CartItem.customizations))
        .filter(Cart.user_id == user_id)
        .first()
    )
    if not cart:
        cart = Cart(user_id=user_id)
        db.add(cart)
        db.flush()
    return cart

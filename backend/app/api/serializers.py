from decimal import Decimal

from app.models import (
    Cart,
    CustomerAddress,
    DeliveryAssignment,
    DeliveryPartner,
    FoodItem,
    Order,
    RestaurantProfile,
    User,
)
from app.api.deps import user_roles


def dec(value) -> str | None:
    if value is None:
        return None
    return str(value)


def user_out(user: User) -> dict:
    return {
        "id": str(user.id),
        "email": user.email,
        "phone": user.phone,
        "full_name": user.full_name,
        "roles": user_roles(user),
        "is_active": user.is_active,
        "is_suspended": user.is_suspended,
        "email_verified": user.email_verified,
        "phone_verified": user.phone_verified,
    }


def restaurant_out(r: RestaurantProfile, extra: dict | None = None) -> dict:
    data = {
        "id": str(r.id),
        "name": r.name,
        "slug": r.slug,
        "description": r.description,
        "phone": r.phone,
        "email": r.email,
        "address_line": r.address_line,
        "lat": dec(r.lat),
        "lng": dec(r.lng),
        "cover_image_url": r.cover_image_url,
        "logo_url": r.logo_url,
        "is_veg_only": r.is_veg_only,
        "is_open": r.is_open,
        "is_accepting_orders": r.is_accepting_orders,
        "temporarily_closed": r.temporarily_closed,
        "verification_status": r.verification_status,
        "avg_rating": dec(r.avg_rating),
        "rating_count": r.rating_count,
        "avg_prep_minutes": r.avg_prep_minutes,
        "min_order_value": dec(r.min_order_value),
        "delivery_fee": dec(r.delivery_fee),
        "cost_for_two": dec(r.cost_for_two),
        "is_featured": r.is_featured,
        "opening_time": r.opening_time.isoformat() if r.opening_time else None,
        "closing_time": r.closing_time.isoformat() if r.closing_time else None,
        "city_id": str(r.city_id),
        "commission_percent": dec(r.commission_percent),
    }
    if extra:
        data.update(extra)
    return data


def food_out(item: FoodItem) -> dict:
    return {
        "id": str(item.id),
        "restaurant_id": str(item.restaurant_id),
        "category_id": str(item.category_id) if item.category_id else None,
        "name": item.name,
        "description": item.description,
        "price": dec(item.price),
        "discounted_price": dec(item.discounted_price),
        "is_veg": item.is_veg,
        "is_available": item.is_available,
        "is_bestseller": item.is_bestseller,
        "is_featured": item.is_featured,
        "allergens": item.allergens,
        "avg_rating": dec(item.avg_rating),
        "images": [{"id": str(img.id), "url": img.url} for img in item.images],
        "variants": [
            {"id": str(v.id), "name": v.name, "price_delta": dec(v.price_delta), "is_default": v.is_default}
            for v in item.variants
            if v.deleted_at is None
        ],
        "addons": [
            {
                "id": str(link.addon.id),
                "name": link.addon.name,
                "price": dec(link.addon.price),
                "is_available": link.addon.is_available,
            }
            for link in item.addon_links
            if link.addon and link.addon.deleted_at is None
        ],
    }


def address_out(a: CustomerAddress) -> dict:
    return {
        "id": str(a.id),
        "label": a.label,
        "line1": a.line1,
        "line2": a.line2,
        "city": a.city,
        "pincode": a.pincode,
        "lat": dec(a.lat),
        "lng": dec(a.lng),
        "is_default": a.is_default,
        "delivery_instructions": a.delivery_instructions,
    }


def order_out(order: Order, extra: dict | None = None) -> dict:
    data = {
        "id": str(order.id),
        "order_number": order.order_number,
        "customer_id": str(order.customer_id),
        "restaurant_id": str(order.restaurant_id),
        "restaurant_name": order.restaurant.name if order.restaurant else None,
        "status": order.status,
        "payment_method": order.payment_method,
        "payment_status": "paid" if order.status == "delivered" and order.payment_method == "cod" and order.payment_status == "cod_pending" else order.payment_status,
        "subtotal": dec(order.subtotal),
        "tax_amount": dec(order.tax_amount),
        "delivery_fee": dec(order.delivery_fee),
        "platform_fee": dec(order.platform_fee),
        "discount_amount": dec(order.discount_amount),
        "tip_amount": dec(order.tip_amount),
        "total_amount": dec(order.total_amount),
        "delivery_instructions": order.delivery_instructions,
        "special_instructions": order.special_instructions,
        "prep_minutes": order.prep_minutes,
        "cancellation_reason": order.cancellation_reason,
        "delayed": order.delayed,
        "estimated_delivery_at": order.estimated_delivery_at.isoformat() if order.estimated_delivery_at else None,
        "delivered_at": order.delivered_at.isoformat() if order.delivered_at else None,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "items": [
            {
                "id": str(i.id),
                "food_item_id": str(i.food_item_id),
                "name": i.name,
                "quantity": i.quantity,
                "unit_price": dec(i.unit_price),
                "variant_name": i.variant_name,
                "special_instructions": i.special_instructions,
                "customizations": [{"addon_name": c.addon_name, "price": dec(c.price)} for c in i.customizations],
            }
            for i in order.items
        ],
        "timeline": [
            {
                "from_status": h.from_status,
                "to_status": h.to_status,
                "note": h.note,
                "created_at": h.created_at.isoformat() if h.created_at else None,
            }
            for h in sorted(
                order.status_history,
                key=lambda x: (
                    x.created_at.timestamp() if x.created_at else 0,
                    {
                        "placed": 1,
                        "payment_confirmed": 2,
                        "restaurant_notified": 3,
                        "accepted": 4,
                        "preparing": 5,
                        "ready_for_pickup": 6,
                        "partner_assigned": 7,
                        "partner_at_restaurant": 8,
                        "picked_up": 9,
                        "out_for_delivery": 10,
                        "delivered": 11,
                        "cancelled": 12,
                        "rejected": 12,
                        "payment_failed": 12,
                    }.get(x.to_status, 50),
                ),
            )
        ],
        "address": address_out(order.address) if order.address else None,
    }
    if extra:
        data.update(extra)
    return data


def partner_out(p: DeliveryPartner) -> dict:
    return {
        "id": str(p.id),
        "user_id": str(p.user_id),
        "approval_status": p.approval_status,
        "is_online": p.is_online,
        "vehicle_type": p.vehicle_type,
        "vehicle_number": p.vehicle_number,
        "license_number": p.license_number,
        "current_lat": dec(p.current_lat),
        "current_lng": dec(p.current_lng),
        "avg_rating": dec(p.avg_rating),
        "address": p.address,
        "full_name": p.user.full_name if p.user else None,
        "phone": p.user.phone if p.user else None,
    }

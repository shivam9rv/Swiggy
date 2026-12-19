from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_optional_user
from app.api.serializers import food_out, restaurant_out
from app.core.redis import cache_get, cache_set
from app.db.session import get_db
from app.models import (
    City,
    Cuisine,
    FoodCategory,
    FoodItem,
    FoodItemAddon,
    PromotionalBanner,
    RecentlyViewed,
    RestaurantCategory,
    RestaurantProfile,
    RestaurantReview,
    User,
)
from app.services.helpers import utcnow

router = APIRouter(tags=["catalog"])


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/config/public")
def public_config():
    from app.core.config import settings

    return {
        "app_name": settings.app_name,
        "google_maps_api_key": settings.google_maps_api_key or None,
        "google_client_id": settings.google_client_id or None,
        "razorpay_key_id": settings.razorpay_key_id or None,
        "integrations": {
            "razorpay": settings.razorpay_enabled,
            "google_login": settings.google_login_enabled,
            "google_maps": settings.maps_enabled,
            "fcm": settings.fcm_enabled,
            "smtp": settings.smtp_enabled,
            "sms": settings.sms_enabled,
            "local_dev_fallback": settings.local_dev_fallback,
        },
        "fallback_labels": {
            "payments": None if settings.razorpay_enabled else "LOCAL/DEV payment fallback — Razorpay keys are not configured",
            "maps": None if settings.maps_enabled else "LOCAL/DEV maps fallback — Google Maps key is not configured",
            "google_login": None if settings.google_login_enabled else "LOCAL/DEV Google login fallback — GOOGLE_CLIENT_ID is not configured",
            "otp": None if settings.sms_enabled else "LOCAL/DEV OTP fallback — SMS provider is not configured",
            "email": None if settings.smtp_enabled else "LOCAL/DEV SMTP fallback — SMTP is not configured",
            "fcm": None if settings.fcm_enabled else "LOCAL/DEV FCM fallback — Firebase credentials are not configured",
        },
    }


@router.get("/cities")
def list_cities(db: Session = Depends(get_db)):
    rows = db.query(City).filter(City.deleted_at.is_(None), City.is_active.is_(True)).all()
    return [
        {
            "id": str(c.id),
            "name": c.name,
            "state": c.state,
            "center_lat": str(c.center_lat),
            "center_lng": str(c.center_lng),
        }
        for c in rows
    ]


@router.get("/cuisines")
def list_cuisines(db: Session = Depends(get_db)):
    rows = db.query(Cuisine).filter(Cuisine.deleted_at.is_(None)).all()
    return [{"id": str(c.id), "name": c.name, "slug": c.slug, "image_url": c.image_url} for c in rows]


@router.get("/banners")
def list_banners(city_id: UUID | None = None, db: Session = Depends(get_db)):
    q = db.query(PromotionalBanner).filter(PromotionalBanner.deleted_at.is_(None), PromotionalBanner.is_active.is_(True))
    if city_id:
        q = q.filter(or_(PromotionalBanner.city_id == city_id, PromotionalBanner.city_id.is_(None)))
    rows = q.order_by(PromotionalBanner.sort_order).all()
    return [{"id": str(b.id), "title": b.title, "image_url": b.image_url, "link_url": b.link_url} for b in rows]


def _distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    from math import asin, cos, radians, sin, sqrt

    dlat = radians(lat2 - lat1)
    dlng = radians(lng2 - lng1)
    a = sin(dlat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng / 2) ** 2
    return 6371 * 2 * asin(sqrt(a))


@router.get("/home")
def home(
    city_id: UUID | None = None,
    lat: float | None = None,
    lng: float | None = None,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    cache_key = f"home:{city_id or 'all'}:{lat or ''}:{lng or ''}"
    cached = cache_get(cache_key)
    q = db.query(RestaurantProfile).filter(
        RestaurantProfile.deleted_at.is_(None),
        RestaurantProfile.verification_status == "approved",
    )
    if city_id:
        q = q.filter(RestaurantProfile.city_id == city_id)
    restaurants = q.all()
    popular = sorted(restaurants, key=lambda r: r.popularity_score, reverse=True)[:4]
    top_rated = sorted(restaurants, key=lambda r: (r.avg_rating, r.rating_count), reverse=True)[:4]
    origin_lat = lat if lat is not None else 23.0225
    origin_lng = lng if lng is not None else 72.5714
    nearby = sorted(restaurants, key=lambda r: _distance_km(origin_lat, origin_lng, float(r.lat), float(r.lng)))[:4]
    offer_ids = {
        row[0]
        for row in db.query(FoodItem.restaurant_id).filter(FoodItem.discounted_price.is_not(None), FoodItem.deleted_at.is_(None)).all()
    }
    offers = [r for r in restaurants if r.id in offer_ids][:4]
    featured = [r for r in restaurants if r.is_featured][:4]
    trending = (
        db.query(FoodItem)
        .options(joinedload(FoodItem.images), joinedload(FoodItem.variants), joinedload(FoodItem.addon_links).joinedload(FoodItemAddon.addon))
        .filter(FoodItem.deleted_at.is_(None), FoodItem.is_available.is_(True), FoodItem.is_bestseller.is_(True))
        .order_by(FoodItem.avg_rating.desc())
        .limit(8)
        .all()
    )
    cuisines = db.query(Cuisine).filter(Cuisine.deleted_at.is_(None)).all()
    banners = db.query(PromotionalBanner).filter(PromotionalBanner.is_active.is_(True), PromotionalBanner.deleted_at.is_(None)).all()
    recent = []
    if user:
        views = (
            db.query(RecentlyViewed)
            .filter(RecentlyViewed.user_id == user.id)
            .order_by(RecentlyViewed.viewed_at.desc())
            .limit(8)
            .all()
        )
        ids = [v.restaurant_id for v in views]
        if ids:
            recent = db.query(RestaurantProfile).filter(RestaurantProfile.id.in_(ids)).all()
    payload = {
        "banners": [{"id": str(b.id), "title": b.title, "image_url": b.image_url, "link_url": b.link_url} for b in banners],
        "popular": [restaurant_out(r) for r in popular],
        "top_rated": [restaurant_out(r) for r in top_rated],
        "nearby": [restaurant_out(r) for r in nearby],
        "featured": [restaurant_out(r) for r in featured],
        "offers": [restaurant_out(r) for r in offers],
        "cuisines": [{"id": str(c.id), "name": c.name, "slug": c.slug, "image_url": c.image_url} for c in cuisines],
        "trending_dishes": [food_out(i) for i in trending],
        "recently_viewed": [restaurant_out(r) for r in recent],
    }
    if not cached:
        cache_set(cache_key, {k: v for k, v in payload.items() if k != "recently_viewed"}, ttl=30)
    return payload


@router.get("/restaurants")
def search_restaurants(
    q: str | None = None,
    city_id: UUID | None = None,
    cuisine: str | None = None,
    veg: bool | None = None,
    min_rating: float | None = None,
    max_delivery_minutes: int | None = None,
    max_cost_for_two: float | None = None,
    offers: bool | None = None,
    sort: str = Query("popularity"),
    db: Session = Depends(get_db),
):
    query = db.query(RestaurantProfile).filter(
        RestaurantProfile.deleted_at.is_(None),
        RestaurantProfile.verification_status == "approved",
    )
    if city_id:
        query = query.filter(RestaurantProfile.city_id == city_id)
    if q:
        like = f"%{q}%"
        food_rest_ids = [row[0] for row in db.query(FoodItem.restaurant_id).filter(FoodItem.name.ilike(like)).all()]
        query = query.filter(or_(RestaurantProfile.name.ilike(like), RestaurantProfile.id.in_(food_rest_ids or [UUID(int=0)])))
    if veg is True:
        query = query.filter(RestaurantProfile.is_veg_only.is_(True))
    if min_rating is not None:
        query = query.filter(RestaurantProfile.avg_rating >= Decimal(str(min_rating)))
    if max_delivery_minutes is not None:
        query = query.filter(RestaurantProfile.avg_prep_minutes <= max_delivery_minutes)
    if max_cost_for_two is not None:
        query = query.filter(RestaurantProfile.cost_for_two <= Decimal(str(max_cost_for_two)))
    if cuisine:
        cuisine_row = db.query(Cuisine).filter(or_(Cuisine.slug == cuisine, Cuisine.name.ilike(cuisine))).first()
        if cuisine_row:
            ids = [r.restaurant_id for r in db.query(RestaurantCategory).filter(RestaurantCategory.cuisine_id == cuisine_row.id)]
            query = query.filter(RestaurantProfile.id.in_(ids or [UUID(int=0)]))
    restaurants = query.all()
    if offers:
        offer_ids = {
            row[0]
            for row in db.query(FoodItem.restaurant_id).filter(FoodItem.discounted_price.is_not(None), FoodItem.deleted_at.is_(None)).all()
        }
        restaurants = [r for r in restaurants if r.id in offer_ids]
    if veg is False:
        nonveg_ids = {row[0] for row in db.query(FoodItem.restaurant_id).filter(FoodItem.is_veg.is_(False)).all()}
        restaurants = [r for r in restaurants if r.id in nonveg_ids]
    if sort == "rating":
        restaurants.sort(key=lambda r: r.avg_rating, reverse=True)
    elif sort == "price":
        restaurants.sort(key=lambda r: r.cost_for_two)
    elif sort == "delivery_time":
        restaurants.sort(key=lambda r: r.avg_prep_minutes)
    else:
        restaurants.sort(key=lambda r: r.popularity_score, reverse=True)
    return [restaurant_out(r) for r in restaurants]


@router.get("/restaurants/{restaurant_id}")
def restaurant_detail(restaurant_id: UUID, user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)):
    restaurant = db.get(RestaurantProfile, restaurant_id)
    if not restaurant or restaurant.deleted_at is not None:
        raise HTTPException(404, "Restaurant not found")
    if user:
        existing = (
            db.query(RecentlyViewed)
            .filter(RecentlyViewed.user_id == user.id, RecentlyViewed.restaurant_id == restaurant.id)
            .first()
        )
        if existing:
            existing.viewed_at = utcnow()
        else:
            db.add(RecentlyViewed(user_id=user.id, restaurant_id=restaurant.id))
        db.commit()
    cuisines = (
        db.query(Cuisine)
        .join(RestaurantCategory, RestaurantCategory.cuisine_id == Cuisine.id)
        .filter(RestaurantCategory.restaurant_id == restaurant.id)
        .all()
    )
    categories = (
        db.query(FoodCategory)
        .filter(FoodCategory.restaurant_id == restaurant.id, FoodCategory.deleted_at.is_(None))
        .order_by(FoodCategory.sort_order)
        .all()
    )
    items = (
        db.query(FoodItem)
        .options(joinedload(FoodItem.images), joinedload(FoodItem.variants), joinedload(FoodItem.addon_links).joinedload(FoodItemAddon.addon))
        .filter(FoodItem.restaurant_id == restaurant.id, FoodItem.deleted_at.is_(None))
        .all()
    )
    reviews = (
        db.query(RestaurantReview)
        .filter(RestaurantReview.restaurant_id == restaurant.id, RestaurantReview.deleted_at.is_(None))
        .order_by(RestaurantReview.created_at.desc())
        .limit(20)
        .all()
    )
    offers = [food_out(i) for i in items if i.discounted_price is not None]
    return {
        "restaurant": restaurant_out(restaurant, {"cuisines": [{"id": str(c.id), "name": c.name} for c in cuisines]}),
        "categories": [{"id": str(c.id), "name": c.name} for c in categories],
        "menu": [food_out(i) for i in items],
        "bestsellers": [food_out(i) for i in items if i.is_bestseller],
        "offers": offers,
        "reviews": [{"id": str(r.id), "rating": r.rating, "comment": r.comment, "created_at": r.created_at.isoformat()} for r in reviews],
    }


@router.get("/search/dishes")
def search_dishes(q: str, db: Session = Depends(get_db)):
    items = (
        db.query(FoodItem)
        .options(joinedload(FoodItem.images), joinedload(FoodItem.variants), joinedload(FoodItem.addon_links).joinedload(FoodItemAddon.addon))
        .filter(FoodItem.deleted_at.is_(None), FoodItem.name.ilike(f"%{q}%"))
        .limit(30)
        .all()
    )
    return [food_out(i) for i in items]

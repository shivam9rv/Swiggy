from datetime import time
from decimal import Decimal

from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import (
    City,
    CommissionRule,
    Coupon,
    Cuisine,
    CustomerAddress,
    CustomerProfile,
    DeliveryPartner,
    FoodAddon,
    FoodCategory,
    FoodImage,
    FoodItem,
    FoodItemAddon,
    FoodVariant,
    Permission,
    PlatformSetting,
    PromotionalBanner,
    ReferralCampaign,
    RestaurantCategory,
    RestaurantProfile,
    Role,
    RolePermission,
    ServiceArea,
    User,
    Wishlist,
)
from app.services.helpers import assign_role

DEMO_PASSWORD = "DemoPass123!"

PERMISSIONS = [
    "orders.read",
    "orders.write",
    "restaurants.manage",
    "partners.manage",
    "finance.manage",
    "support.manage",
    "settings.manage",
]


def seed_if_empty(db: Session | None = None) -> None:
    own = db is None
    db = db or SessionLocal()
    try:
        if db.query(User).filter(User.email == "admin@example.com").first():
            return
        _seed(db)
        db.commit()
    finally:
        if own:
            db.close()


def _seed(db: Session) -> None:
    roles = {}
    for name, desc in [
        ("customer", "Customer"),
        ("restaurant", "Restaurant owner"),
        ("delivery_partner", "Delivery partner"),
        ("admin", "Super administrator"),
        ("support", "Customer support"),
    ]:
        role = Role(name=name, description=desc)
        db.add(role)
        db.flush()
        roles[name] = role
    perms = []
    for code in PERMISSIONS:
        p = Permission(code=code, description=code)
        db.add(p)
        db.flush()
        perms.append(p)
        db.add(RolePermission(role_id=roles["admin"].id, permission_id=p.id))
    db.add(RolePermission(role_id=roles["support"].id, permission_id=perms[0].id))
    db.add(RolePermission(role_id=roles["support"].id, permission_id=perms[5].id))

    city = City(name="Bengaluru", state="Karnataka", center_lat=Decimal("12.9716000"), center_lng=Decimal("77.5946000"))
    db.add(city)
    db.flush()
    db.add(ServiceArea(city_id=city.id, name="Central Bengaluru", radius_km=Decimal("10.00")))

    settings = {
        "tax_percent": "5.00",
        "platform_fee": "6.00",
        "delivery_fee": "29.00",
        "min_order_value": "99.00",
        "delivery_radius_km": "10.00",
        "cod_enabled": "true",
        "commission_percent": "18.00",
        "partner_base_earning": "35.00",
        "cancellation_window_minutes": "5",
        "notification_email": "true",
        "notification_push": "true",
    }
    for k, v in settings.items():
        db.add(PlatformSetting(key=k, value=v, description=k.replace("_", " ")))
    db.add(CommissionRule(name="Default commission", percent=Decimal("18.00")))
    db.add(ReferralCampaign(name="Launch referral", reward_points=50))

    cuisines = []
    for name, slug in [("North Indian", "north-indian"), ("South Indian", "south-indian"), ("Chinese", "chinese"), ("Biryani", "biryani"), ("Desserts", "desserts")]:
        c = Cuisine(name=name, slug=slug, image_url=f"https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=400")
        db.add(c)
        db.flush()
        cuisines.append(c)

    db.add(
        PromotionalBanner(
            title="Flat 50 off on first order",
            image_url="https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1200",
            link_url="/restaurants",
            city_id=city.id,
        )
    )
    db.add(Coupon(code="WELCOME50", description="₹50 off on orders above ₹199", discount_type="flat", discount_value=Decimal("50.00"), min_order_value=Decimal("199.00"), max_discount=Decimal("50.00"), per_user_limit=3))
    db.add(Coupon(code="TASTY20", description="20% off up to ₹80", discount_type="percent", discount_value=Decimal("20.00"), min_order_value=Decimal("249.00"), max_discount=Decimal("80.00"), per_user_limit=2))

    def make_user(email, phone, name, role):
        user = User(email=email, phone=phone, full_name=name, password_hash=hash_password(DEMO_PASSWORD), email_verified=True, phone_verified=True)
        db.add(user)
        db.flush()
        assign_role(db, user, role)
        return user

    admin = make_user("admin@example.com", "9000000001", "Platform Admin", "admin")
    support = make_user("support@example.com", "9000000002", "Support Agent", "support")
    customer = make_user("customer@example.com", "9000000003", "Asha Customer", "customer")
    owner = make_user("restaurant@example.com", "9000000004", "Ravi Owner", "restaurant")
    owner2 = make_user("spice@example.com", "9000000006", "Meera Owner", "restaurant")
    partner_user = make_user("partner@example.com", "9000000005", "Kiran Rider", "delivery_partner")

    db.add(CustomerProfile(user_id=customer.id, default_city_id=city.id, referral_code="ASHA50", reward_points=20))
    db.add(Wishlist(user_id=customer.id))
    db.add(
        CustomerAddress(
            user_id=customer.id,
            label="Home",
            line1="12 MG Road",
            city="Bengaluru",
            pincode="560001",
            lat=Decimal("12.9750000"),
            lng=Decimal("77.6050000"),
            is_default=True,
            delivery_instructions="Leave at the door",
        )
    )

    restaurants_data = [
        (owner, "Saffron Kitchen", "saffron-kitchen", "North Indian comfort food", Decimal("12.9719000"), Decimal("77.6412000"), False, cuisines[0], Decimal("4.60"), 420),
        (owner2, "Coastal Spice", "coastal-spice", "South Indian and seafood", Decimal("12.9352000"), Decimal("77.6245000"), False, cuisines[1], Decimal("4.40"), 310),
    ]
    menus = {
        "saffron-kitchen": [
            ("Butter Chicken", "Creamy tomato gravy", Decimal("320.00"), Decimal("289.00"), False, True, "Dairy"),
            ("Paneer Tikka", "Char grilled cottage cheese", Decimal("240.00"), None, True, True, "Dairy"),
            ("Dal Makhani", "Slow cooked black lentils", Decimal("210.00"), None, True, False, "Dairy"),
            ("Garlic Naan", "Tandoor baked bread", Decimal("60.00"), None, True, False, "Gluten"),
        ],
        "coastal-spice": [
            ("Masala Dosa", "Crisp rice crepe with potato", Decimal("120.00"), Decimal("99.00"), True, True, None),
            ("Chicken Chettinad", "Peppery Tamil chicken", Decimal("280.00"), None, False, True, None),
            ("Filter Coffee", "South Indian filter coffee", Decimal("50.00"), None, True, False, "Dairy"),
            ("Ghee Roast", "Crisp dosa with ghee", Decimal("140.00"), None, True, False, "Dairy"),
        ],
    }

    for owner_user, name, slug, desc, lat, lng, veg, cuisine, rating, popularity in restaurants_data:
        restaurant = RestaurantProfile(
            owner_user_id=owner_user.id,
            city_id=city.id,
            name=name,
            slug=slug,
            description=desc,
            phone=owner_user.phone,
            email=owner_user.email,
            address_line="Bengaluru",
            lat=lat,
            lng=lng,
            cover_image_url="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200",
            logo_url="https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=200",
            is_veg_only=veg,
            verification_status="approved",
            avg_rating=rating,
            rating_count=120,
            avg_prep_minutes=25,
            min_order_value=Decimal("99.00"),
            delivery_fee=Decimal("29.00"),
            cost_for_two=Decimal("450.00"),
            popularity_score=popularity,
            is_featured=True,
            opening_time=time(9, 0),
            closing_time=time(23, 0),
        )
        db.add(restaurant)
        db.flush()
        db.add(RestaurantCategory(restaurant_id=restaurant.id, cuisine_id=cuisine.id))
        cat = FoodCategory(restaurant_id=restaurant.id, name="Recommended", sort_order=1)
        db.add(cat)
        db.flush()
        addon = FoodAddon(restaurant_id=restaurant.id, name="Extra cheese", price=Decimal("30.00"))
        db.add(addon)
        db.flush()
        for item_name, item_desc, price, discounted, is_veg, bestseller, allergens in menus[slug]:
            item = FoodItem(
                restaurant_id=restaurant.id,
                category_id=cat.id,
                name=item_name,
                description=item_desc,
                price=price,
                discounted_price=discounted,
                is_veg=is_veg,
                is_bestseller=bestseller,
                allergens=allergens,
                avg_rating=Decimal("4.50"),
            )
            db.add(item)
            db.flush()
            db.add(FoodImage(food_item_id=item.id, url="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600"))
            db.add(FoodVariant(food_item_id=item.id, name="Regular", price_delta=Decimal("0.00"), is_default=True))
            db.add(FoodVariant(food_item_id=item.id, name="Large", price_delta=Decimal("40.00")))
            db.add(FoodItemAddon(food_item_id=item.id, addon_id=addon.id))

    db.add(
        DeliveryPartner(
            user_id=partner_user.id,
            city_id=city.id,
            address="Indiranagar, Bengaluru",
            vehicle_type="bike",
            vehicle_number="KA01AB1234",
            license_number="KA0120210001",
            approval_status="approved",
            is_online=True,
            current_lat=Decimal("12.9780000"),
            current_lng=Decimal("77.6400000"),
        )
    )


if __name__ == "__main__":
    seed_if_empty()
    print("Seed complete")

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
    SupportMessage,
    SupportTicket,
    User,
    Wishlist,
)
from app.services.helpers import assign_role

DEMO_PASSWORD = "DemoPass123!"
LAUNCH_CITY = "Ahmedabad"
LAUNCH_STATE = "Gujarat"
LAUNCH_LAT = Decimal("23.0225000")
LAUNCH_LNG = Decimal("72.5714000")

PERMISSIONS = [
    "orders.read",
    "orders.write",
    "restaurants.manage",
    "partners.manage",
    "finance.manage",
    "support.manage",
    "settings.manage",
]

CUISINE_IMAGES = {
    "north-indian": "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400",
    "south-indian": "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=400",
    "chinese": "https://images.unsplash.com/photo-1525755662778-989d0524087e?w=400",
    "biryani": "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=400",
    "desserts": "https://images.unsplash.com/photo-1551024506-0bccd828d307?w=400",
    "healthy": "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=400",
}


def seed_if_empty(db: Session | None = None) -> None:
    own = db is None
    db = db or SessionLocal()
    try:
        if db.query(User).filter(User.email == "admin@example.com").first():
            _expand_catalog_if_needed(db)
            db.commit()
            from app.services.metrics import ensure_finance_records, reconcile_cod_payments

            reconcile_cod_payments(db)
            ensure_finance_records(db)
            _ensure_demo_ticket(db)
            db.commit()
            return
        _seed(db)
        db.commit()
        from app.services.metrics import ensure_finance_records, reconcile_cod_payments

        reconcile_cod_payments(db)
        ensure_finance_records(db)
        _ensure_demo_ticket(db)
        db.commit()
    finally:
        if own:
            db.close()


def _relocate_launch_city(db: Session) -> City | None:
    city = db.query(City).filter(City.name.in_([LAUNCH_CITY, "Bengaluru"])).first()
    if not city:
        city = db.query(City).first()
    if not city:
        return None
    city.name = LAUNCH_CITY
    city.state = LAUNCH_STATE
    city.center_lat = LAUNCH_LAT
    city.center_lng = LAUNCH_LNG
    if not db.query(PlatformSetting).filter(PlatformSetting.key == "payment_methods").first():
        db.add(PlatformSetting(key="payment_methods", value="cod,upi,card,netbanking,razorpay", description="payment methods"))
    for area in db.query(ServiceArea).filter(ServiceArea.city_id == city.id).all():
        if "Bengaluru" in area.name or area.name.startswith("Central"):
            area.name = "Central Ahmedabad"
    for address in db.query(CustomerAddress).all():
        if address.city in {"Bengaluru", "Bangalore"} or address.line1 == "12 MG Road":
            address.city = LAUNCH_CITY
            address.line1 = "12 CG Road" if address.line1 == "12 MG Road" else address.line1
            address.pincode = "380009"
            address.lat = Decimal("23.0330000")
            address.lng = Decimal("72.5570000")
    partners = {
        "partner": ("Navrangpura, Ahmedabad", "GJ01AB1234", "GJ0120210001", Decimal("23.0360000"), Decimal("72.5610000")),
        "rider2": ("Satellite, Ahmedabad", "GJ05CD7788", "GJ0520220002", None, None),
    }
    for partner in db.query(DeliveryPartner).all():
        user = db.get(User, partner.user_id)
        key = "rider2" if user and user.email == "rider2@example.com" else "partner"
        address, vehicle, license_number, lat, lng = partners[key]
        if partner.address and ("Bengaluru" in partner.address or "Indiranagar" in partner.address or "Koramangala" in partner.address):
            partner.address = address
            partner.vehicle_number = vehicle
            partner.license_number = license_number
            if lat is not None:
                partner.current_lat = lat
                partner.current_lng = lng
        partner.city_id = city.id
    return city


def _expand_catalog_if_needed(db: Session) -> None:
    city = _relocate_launch_city(db)
    if not city:
        return
    for name, slug in [
        ("North Indian", "north-indian"),
        ("South Indian", "south-indian"),
        ("Chinese", "chinese"),
        ("Biryani", "biryani"),
        ("Desserts", "desserts"),
        ("Healthy", "healthy"),
    ]:
        cuisine = db.query(Cuisine).filter(Cuisine.slug == slug).first()
        if cuisine:
            cuisine.image_url = CUISINE_IMAGES[slug]
        else:
            db.add(Cuisine(name=name, slug=slug, image_url=CUISINE_IMAGES[slug]))
    db.flush()
    if not db.query(PromotionalBanner).filter(PromotionalBanner.title == "Weekend biryani fest").first():
        db.add(
            PromotionalBanner(
                title="Weekend biryani fest",
                image_url="https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=1200",
                link_url="/restaurants?cuisine=biryani",
                city_id=city.id,
                sort_order=2,
            )
        )
    _ensure_extra_catalog(db, city)
    _ensure_demo_ticket(db)
    partner2 = db.query(User).filter(User.email == "rider2@example.com").first()
    if not partner2:
        partner2 = User(
            email="rider2@example.com",
            phone="9000000007",
            full_name="Nisha Rider",
            password_hash=hash_password(DEMO_PASSWORD),
            email_verified=True,
            phone_verified=True,
        )
        db.add(partner2)
        db.flush()
        assign_role(db, partner2, "delivery_partner")
    if not db.query(DeliveryPartner).filter(DeliveryPartner.user_id == partner2.id).first():
        db.add(
            DeliveryPartner(
                user_id=partner2.id,
                city_id=city.id,
                address="Satellite, Ahmedabad",
                vehicle_type="scooter",
                vehicle_number="GJ05CD7788",
                license_number="GJ0520220002",
                approval_status="pending",
                is_online=False,
            )
        )


def _ensure_demo_ticket(db: Session) -> None:
    if db.query(SupportTicket).first():
        return
    customer = db.query(User).filter(User.email == "customer@example.com").first()
    if not customer:
        return
    ticket = SupportTicket(user_id=customer.id, subject="Order packaging question", status="open")
    db.add(ticket)
    db.flush()
    db.add(SupportMessage(ticket_id=ticket.id, sender_id=customer.id, body="Please confirm the packaging was sealed."))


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

    city = City(name=LAUNCH_CITY, state=LAUNCH_STATE, center_lat=LAUNCH_LAT, center_lng=LAUNCH_LNG)
    db.add(city)
    db.flush()
    db.add(ServiceArea(city_id=city.id, name="Central Ahmedabad", radius_km=Decimal("10.00")))

    settings = {
        "tax_percent": "5.00",
        "platform_fee": "6.00",
        "delivery_fee": "29.00",
        "min_order_value": "99.00",
        "delivery_radius_km": "10.00",
        "cod_enabled": "true",
        "payment_methods": "cod,upi,card,netbanking,razorpay",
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

    for name, slug in [
        ("North Indian", "north-indian"),
        ("South Indian", "south-indian"),
        ("Chinese", "chinese"),
        ("Biryani", "biryani"),
        ("Desserts", "desserts"),
        ("Healthy", "healthy"),
    ]:
        db.add(Cuisine(name=name, slug=slug, image_url=CUISINE_IMAGES[slug]))
    db.flush()

    db.add(PromotionalBanner(title="Flat 50 off on first order", image_url="https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1200", link_url="/restaurants", city_id=city.id, sort_order=1))
    db.add(PromotionalBanner(title="Weekend biryani fest", image_url="https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=1200", link_url="/restaurants?cuisine=biryani", city_id=city.id, sort_order=2))
    db.add(Coupon(code="WELCOME50", description="₹50 off on orders above ₹199", discount_type="flat", discount_value=Decimal("50.00"), min_order_value=Decimal("199.00"), max_discount=Decimal("50.00"), per_user_limit=3))
    db.add(Coupon(code="TASTY20", description="20% off up to ₹80", discount_type="percent", discount_value=Decimal("20.00"), min_order_value=Decimal("249.00"), max_discount=Decimal("80.00"), per_user_limit=2))

    def make_user(email, phone, name, role):
        user = User(email=email, phone=phone, full_name=name, password_hash=hash_password(DEMO_PASSWORD), email_verified=True, phone_verified=True)
        db.add(user)
        db.flush()
        assign_role(db, user, role)
        return user

    make_user("admin@example.com", "9000000001", "Platform Admin", "admin")
    make_user("support@example.com", "9000000002", "Support Agent", "support")
    customer = make_user("customer@example.com", "9000000003", "Asha Customer", "customer")
    make_user("restaurant@example.com", "9000000004", "Ravi Owner", "restaurant")
    make_user("spice@example.com", "9000000006", "Meera Owner", "restaurant")
    partner_user = make_user("partner@example.com", "9000000005", "Kiran Rider", "delivery_partner")
    partner2 = make_user("rider2@example.com", "9000000007", "Nisha Rider", "delivery_partner")

    db.add(CustomerProfile(user_id=customer.id, default_city_id=city.id, referral_code="ASHA50", reward_points=20))
    db.add(Wishlist(user_id=customer.id))
    db.add(
        CustomerAddress(
            user_id=customer.id,
            label="Home",
            line1="12 CG Road",
            city="Ahmedabad",
            pincode="380009",
            lat=Decimal("23.0330000"),
            lng=Decimal("72.5570000"),
            is_default=True,
            delivery_instructions="Leave at the door",
        )
    )

    _ensure_extra_catalog(db, city)

    db.add(
        DeliveryPartner(
            user_id=partner_user.id,
            city_id=city.id,
            address="Navrangpura, Ahmedabad",
            vehicle_type="bike",
            vehicle_number="GJ01AB1234",
            license_number="GJ0120210001",
            approval_status="approved",
            is_online=True,
            current_lat=Decimal("23.0360000"),
            current_lng=Decimal("72.5610000"),
        )
    )
    db.add(
        DeliveryPartner(
            user_id=partner2.id,
            city_id=city.id,
            address="Satellite, Ahmedabad",
            vehicle_type="scooter",
            vehicle_number="GJ05CD7788",
            license_number="GJ0520220002",
            approval_status="pending",
            is_online=False,
        )
    )


def _cuisine(db: Session, slug: str) -> Cuisine:
    return db.query(Cuisine).filter(Cuisine.slug == slug).one()


def _owner(db: Session, email: str, phone: str, name: str) -> User:
    user = db.query(User).filter(User.email == email).first()
    if user:
        return user
    user = User(email=email, phone=phone, full_name=name, password_hash=hash_password(DEMO_PASSWORD), email_verified=True, phone_verified=True)
    db.add(user)
    db.flush()
    assign_role(db, user, "restaurant")
    return user


def _ensure_extra_catalog(db: Session, city: City) -> None:
    catalog = [
        {
            "email": "restaurant@example.com",
            "phone": "9000000004",
            "owner": "Ravi Owner",
            "name": "Saffron Kitchen",
            "slug": "saffron-kitchen",
            "desc": "North Indian comfort food from the tandoor",
            "address": "CG Road, Navrangpura",
            "lat": "23.0330000",
            "lng": "72.5610000",
            "veg": False,
            "cuisine": "north-indian",
            "rating": "4.40",
            "popularity": 520,
            "featured": True,
            "prep": 28,
            "cost": "500.00",
            "fee": "29.00",
            "cover": "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200",
            "menu": [
                ("Butter Chicken", "Creamy tomato gravy", "320.00", "289.00", False, True, "Dairy", "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=600"),
                ("Paneer Tikka", "Char grilled cottage cheese", "240.00", None, True, True, "Dairy", "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?w=600"),
                ("Dal Makhani", "Slow cooked black lentils", "210.00", None, True, False, "Dairy", "https://images.unsplash.com/photo-1546833999-b9f581a1996d?w=600"),
                ("Garlic Naan", "Tandoor baked bread", "60.00", None, True, False, "Gluten", "https://images.unsplash.com/photo-1565557623262-b51c2513a641?w=600"),
            ],
        },
        {
            "email": "spice@example.com",
            "phone": "9000000006",
            "owner": "Meera Owner",
            "name": "Coastal Spice",
            "slug": "coastal-spice",
            "desc": "South Indian breakfast and coastal seafood",
            "address": "Satellite Road",
            "lat": "23.0300000",
            "lng": "72.5170000",
            "veg": False,
            "cuisine": "south-indian",
            "rating": "4.70",
            "popularity": 310,
            "featured": False,
            "prep": 22,
            "cost": "350.00",
            "fee": "25.00",
            "cover": "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=1200",
            "menu": [
                ("Masala Dosa", "Crisp rice crepe with potato", "120.00", "99.00", True, True, None, "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?w=600"),
                ("Chicken Chettinad", "Peppery Tamil chicken", "280.00", None, False, True, None, "https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?w=600"),
                ("Filter Coffee", "South Indian filter coffee", "50.00", None, True, False, "Dairy", "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600"),
                ("Ghee Roast", "Crisp dosa with ghee", "140.00", None, True, False, "Dairy", "https://images.unsplash.com/photo-1630383249896-424e482df921?w=600"),
            ],
        },
        {
            "email": "wok@example.com",
            "phone": "9000000008",
            "owner": "Chen Owner",
            "name": "Dragon Wok",
            "slug": "dragon-wok",
            "desc": "Wok-tossed Chinese plates and dumplings",
            "address": "Vastrapur Lake Road",
            "lat": "23.0395000",
            "lng": "72.5290000",
            "veg": False,
            "cuisine": "chinese",
            "rating": "4.20",
            "popularity": 280,
            "featured": True,
            "prep": 30,
            "cost": "400.00",
            "fee": "35.00",
            "cover": "https://images.unsplash.com/photo-1552566626-52f8b828add9?w=1200",
            "menu": [
                ("Hakka Noodles", "Wok tossed noodles", "190.00", "169.00", True, True, "Gluten", "https://images.unsplash.com/photo-1585032226651-759b368d7246?w=600"),
                ("Chilli Chicken", "Spicy Indo-Chinese chicken", "260.00", None, False, True, None, "https://images.unsplash.com/photo-1525755662778-989d0524087e?w=600"),
                ("Veg Manchurian", "Fried vegetable dumplings", "180.00", None, True, False, None, "https://images.unsplash.com/photo-1496116218417-1a781b1c416c?w=600"),
            ],
        },
        {
            "email": "biryani@example.com",
            "phone": "9000000009",
            "owner": "Imran Owner",
            "name": "Biryani House",
            "slug": "biryani-house",
            "desc": "Hyderabadi dum biryani and kebabs",
            "address": "Maninagar",
            "lat": "22.9965000",
            "lng": "72.6030000",
            "veg": False,
            "cuisine": "biryani",
            "rating": "4.50",
            "popularity": 640,
            "featured": True,
            "prep": 35,
            "cost": "380.00",
            "fee": "19.00",
            "cover": "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=1200",
            "menu": [
                ("Chicken Dum Biryani", "Slow cooked dum biryani", "290.00", "249.00", False, True, None, "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600"),
                ("Veg Biryani", "Fragrant vegetable biryani", "220.00", None, True, True, None, "https://images.unsplash.com/photo-1589302168068-964664d93dc0?w=600"),
                ("Seekh Kebab", "Charcoal minced kebabs", "240.00", None, False, False, None, "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?w=600"),
            ],
        },
        {
            "email": "sweet@example.com",
            "phone": "9000000010",
            "owner": "Tara Owner",
            "name": "Sweet Theory",
            "slug": "sweet-theory",
            "desc": "Cakes, kulfi and plated desserts",
            "address": "Prahlad Nagar",
            "lat": "23.0120000",
            "lng": "72.5100000",
            "veg": True,
            "cuisine": "desserts",
            "rating": "4.85",
            "popularity": 190,
            "featured": False,
            "prep": 18,
            "cost": "250.00",
            "fee": "22.00",
            "cover": "https://images.unsplash.com/photo-1551024506-0bccd828d307?w=1200",
            "menu": [
                ("Chocolate Truffle", "Dark chocolate cake slice", "160.00", "139.00", True, True, "Dairy", "https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=600"),
                ("Kulfi Falooda", "Malai kulfi with falooda", "140.00", None, True, True, "Dairy", "https://images.unsplash.com/photo-1488477181946-6428a0291777?w=600"),
                ("Gulab Jamun", "Warm milk dumplings", "90.00", None, True, False, "Dairy", "https://images.unsplash.com/photo-1666190092159-3171cf0fbb12?w=600"),
            ],
        },
        {
            "email": "green@example.com",
            "phone": "9000000011",
            "owner": "Leela Owner",
            "name": "Green Bowl",
            "slug": "green-bowl",
            "desc": "Salads, grain bowls and cold-pressed juices",
            "address": "Bodakdev",
            "lat": "23.0400000",
            "lng": "72.5120000",
            "veg": True,
            "cuisine": "healthy",
            "rating": "4.60",
            "popularity": 240,
            "featured": True,
            "prep": 20,
            "cost": "320.00",
            "fee": "27.00",
            "cover": "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=1200",
            "menu": [
                ("Buddha Bowl", "Quinoa, greens and tahini", "260.00", "229.00", True, True, None, "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=600"),
                ("Avocado Toast", "Sourdough and smashed avocado", "210.00", None, True, True, "Gluten", "https://images.unsplash.com/photo-1541519227354-08fa5d50c44d?w=600"),
                ("Green Juice", "Cucumber, apple and mint", "120.00", None, True, False, None, "https://images.unsplash.com/photo-1610970881699-44a5587cabec?w=600"),
            ],
        },
        {
            "email": "tandoor@example.com",
            "phone": "9000000012",
            "owner": "Kabir Owner",
            "name": "Tandoor Nights",
            "slug": "tandoor-nights",
            "desc": "Late-night kebabs and rich gravies",
            "address": "SG Highway",
            "lat": "23.0500000",
            "lng": "72.5070000",
            "veg": False,
            "cuisine": "north-indian",
            "rating": "4.10",
            "popularity": 150,
            "featured": False,
            "prep": 32,
            "cost": "550.00",
            "fee": "39.00",
            "cover": "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=1200",
            "menu": [
                ("Tandoori Chicken", "Yogurt marinated chicken", "340.00", None, False, True, "Dairy", "https://images.unsplash.com/photo-1610057099443-fde8c4d50f91?w=600"),
                ("Paneer Butter Masala", "Cottage cheese in tomato gravy", "250.00", "229.00", True, True, "Dairy", "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=600"),
            ],
        },
        {
            "email": "filter@example.com",
            "phone": "9000000013",
            "owner": "Anu Owner",
            "name": "Filter and Co",
            "slug": "filter-and-co",
            "desc": "Cafe plates, idli and filter coffee",
            "address": "Paldi",
            "lat": "23.0130000",
            "lng": "72.5620000",
            "veg": True,
            "cuisine": "south-indian",
            "rating": "4.90",
            "popularity": 205,
            "featured": False,
            "prep": 15,
            "cost": "200.00",
            "fee": "18.00",
            "cover": "https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=1200",
            "menu": [
                ("Idli Sambar", "Steamed rice cakes", "80.00", None, True, True, None, "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600"),
                ("Rava Kesari", "Semolina dessert", "70.00", "59.00", True, False, "Dairy", "https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600"),
                ("Degree Coffee", "Strong filter coffee", "45.00", None, True, True, "Dairy", "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=600"),
            ],
        },
    ]

    for row in catalog:
        if db.query(RestaurantProfile).filter(RestaurantProfile.slug == row["slug"]).first():
            existing = db.query(RestaurantProfile).filter(RestaurantProfile.slug == row["slug"]).one()
            existing.cover_image_url = row["cover"]
            existing.avg_rating = Decimal(row["rating"])
            existing.popularity_score = row["popularity"]
            existing.is_featured = row["featured"]
            existing.avg_prep_minutes = row["prep"]
            existing.cost_for_two = Decimal(row["cost"])
            existing.address_line = row["address"]
            existing.lat = Decimal(row["lat"])
            existing.lng = Decimal(row["lng"])
            existing.description = row["desc"]
            existing.is_veg_only = row["veg"]
            existing.delivery_fee = Decimal(row["fee"])
            existing_items = {i.name: i for i in db.query(FoodItem).filter(FoodItem.restaurant_id == existing.id).all()}
            cat = db.query(FoodCategory).filter(FoodCategory.restaurant_id == existing.id).first()
            if not cat:
                cat = FoodCategory(restaurant_id=existing.id, name="Recommended", sort_order=1)
                db.add(cat)
                db.flush()
            addon = db.query(FoodAddon).filter(FoodAddon.restaurant_id == existing.id).first()
            if not addon:
                addon = FoodAddon(restaurant_id=existing.id, name="Extra cheese", price=Decimal("30.00"))
                db.add(addon)
                db.flush()
            for item_name, item_desc, price, discounted, is_veg, bestseller, allergens, image in row["menu"]:
                item = existing_items.get(item_name)
                if item:
                    item.description = item_desc
                    item.price = Decimal(price)
                    item.discounted_price = Decimal(discounted) if discounted else None
                    item.is_veg = is_veg
                    item.is_bestseller = bestseller
                    item.is_featured = bestseller
                    item.allergens = allergens
                    item.avg_rating = Decimal(row["rating"])
                    img = db.query(FoodImage).filter(FoodImage.food_item_id == item.id).first()
                    if img:
                        img.url = image
                    else:
                        db.add(FoodImage(food_item_id=item.id, url=image))
                else:
                    item = FoodItem(
                        restaurant_id=existing.id,
                        category_id=cat.id,
                        name=item_name,
                        description=item_desc,
                        price=Decimal(price),
                        discounted_price=Decimal(discounted) if discounted else None,
                        is_veg=is_veg,
                        is_bestseller=bestseller,
                        is_featured=bestseller,
                        allergens=allergens,
                        avg_rating=Decimal(row["rating"]),
                    )
                    db.add(item)
                    db.flush()
                    db.add(FoodImage(food_item_id=item.id, url=image))
                    db.add(FoodVariant(food_item_id=item.id, name="Regular", price_delta=Decimal("0.00"), is_default=True))
                    db.add(FoodVariant(food_item_id=item.id, name="Large", price_delta=Decimal("40.00")))
                    db.add(FoodItemAddon(food_item_id=item.id, addon_id=addon.id))
            continue
        owner = _owner(db, row["email"], row["phone"], row["owner"])
        restaurant = RestaurantProfile(
            owner_user_id=owner.id,
            city_id=city.id,
            name=row["name"],
            slug=row["slug"],
            description=row["desc"],
            phone=row["phone"],
            email=row["email"],
            address_line=row["address"],
            lat=Decimal(row["lat"]),
            lng=Decimal(row["lng"]),
            cover_image_url=row["cover"],
            logo_url=row["cover"],
            is_veg_only=row["veg"],
            verification_status="approved",
            avg_rating=Decimal(row["rating"]),
            rating_count=80,
            avg_prep_minutes=row["prep"],
            min_order_value=Decimal("99.00"),
            delivery_fee=Decimal(row["fee"]),
            cost_for_two=Decimal(row["cost"]),
            popularity_score=row["popularity"],
            is_featured=row["featured"],
            opening_time=time(9, 0),
            closing_time=time(23, 0),
        )
        db.add(restaurant)
        db.flush()
        db.add(RestaurantCategory(restaurant_id=restaurant.id, cuisine_id=_cuisine(db, row["cuisine"]).id))
        cat = FoodCategory(restaurant_id=restaurant.id, name="Recommended", sort_order=1)
        db.add(cat)
        db.flush()
        addon = FoodAddon(restaurant_id=restaurant.id, name="Extra cheese", price=Decimal("30.00"))
        db.add(addon)
        db.flush()
        for item_name, item_desc, price, discounted, is_veg, bestseller, allergens, image in row["menu"]:
            item = FoodItem(
                restaurant_id=restaurant.id,
                category_id=cat.id,
                name=item_name,
                description=item_desc,
                price=Decimal(price),
                discounted_price=Decimal(discounted) if discounted else None,
                is_veg=is_veg,
                is_bestseller=bestseller,
                is_featured=bestseller,
                allergens=allergens,
                avg_rating=Decimal(row["rating"]),
            )
            db.add(item)
            db.flush()
            db.add(FoodImage(food_item_id=item.id, url=image))
            db.add(FoodVariant(food_item_id=item.id, name="Regular", price_delta=Decimal("0.00"), is_default=True))
            db.add(FoodVariant(food_item_id=item.id, name="Large", price_delta=Decimal("40.00")))
            db.add(FoodItemAddon(food_item_id=item.id, addon_id=addon.id))


if __name__ == "__main__":
    seed_if_empty()
    print("Seed complete")

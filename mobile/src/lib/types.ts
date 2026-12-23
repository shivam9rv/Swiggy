export type User = {
  id: string;
  full_name: string;
  roles: string[];
  email?: string | null;
  phone?: string | null;
};

export type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  user: User;
  label?: string;
};

export type City = {
  id: string;
  name: string;
  state?: string;
  center_lat: string;
  center_lng: string;
};

export type Restaurant = {
  id: string;
  name: string;
  description?: string | null;
  cover_image_url?: string | null;
  avg_rating: string;
  avg_prep_minutes: number;
  cost_for_two: string;
  delivery_fee: string;
  is_veg_only?: boolean;
  address_line?: string | null;
};

export type Dish = {
  id: string;
  name: string;
  restaurant_id: string;
  price: string;
  discounted_price?: string | null;
  images?: { url: string }[];
};

export type HomeData = {
  banners: { id: string; title: string; image_url: string; link_url?: string | null }[];
  popular: Restaurant[];
  top_rated: Restaurant[];
  nearby: Restaurant[];
  featured: Restaurant[];
  offers: Restaurant[];
  recently_viewed: Restaurant[];
  cuisines: { id: string; name: string; slug: string; image_url?: string | null }[];
  trending_dishes: Dish[];
};

export type Food = {
  id: string;
  name: string;
  description?: string | null;
  price: string;
  discounted_price?: string | null;
  is_veg: boolean;
  is_available: boolean;
  is_bestseller: boolean;
  allergens?: string | null;
  images?: { url: string }[];
  variants: { id: string; name: string; price_delta: string }[];
  addons: { id: string; name: string; price: string }[];
};

export type RestaurantDetail = {
  restaurant: {
    id: string;
    name: string;
    description?: string | null;
    avg_rating: string;
    avg_prep_minutes: number;
    delivery_fee: string;
    opening_time: string;
    closing_time: string;
    address_line: string;
    phone: string;
    cover_image_url?: string | null;
    cuisines: { name: string }[];
  };
  menu: Food[];
  bestsellers: Food[];
  offers: Food[];
  reviews: { id: string; rating: number; comment?: string | null }[];
};

export type CartLine = {
  cart_item_id: string;
  name: string;
  quantity: number;
  line_total: string;
  special_instructions?: string | null;
  variant_name?: string | null;
  addons?: { name: string }[];
};

export type Cart = {
  restaurant_name?: string | null;
  restriction_message: string;
  special_instructions?: string | null;
  pricing: {
    lines: CartLine[];
    subtotal: string;
    tax_amount: string;
    delivery_fee: string;
    platform_fee: string;
    discount_amount: string;
    total_amount: string;
    coupon_code?: string | null;
  };
};

export type Address = {
  id: string;
  label: string;
  line1: string;
  city: string;
  pincode?: string;
};

export type OrderSummary = {
  id: string;
  order_number: string;
  status: string;
  total_amount: string;
  restaurant_name?: string;
};

export type OrderDetail = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  total_amount: string;
  restaurant_name?: string;
  restaurant_phone?: string;
  restaurant_address?: string;
  restaurant_lat?: string;
  restaurant_lng?: string;
  delayed?: boolean;
  estimated_delivery_at?: string | null;
  timeline: { to_status: string; note?: string | null; created_at?: string | null }[];
  partner?: {
    name?: string | null;
    phone?: string | null;
    lat?: string | null;
    lng?: string | null;
    vehicle_number?: string | null;
  } | null;
  items: { name: string; quantity: number; unit_price: string }[];
  address?: { line1: string; city: string } | null;
};

export type PublicConfig = {
  fallback_labels: {
    payments?: string | null;
    maps?: string | null;
    google_login?: string | null;
    otp?: string | null;
    email?: string | null;
  };
  integrations: { razorpay: boolean; google_login: boolean; google_maps: boolean };
  google_maps_api_key?: string | null;
};

export type FoodChoice = {
  quantity: number;
  variant_id?: string;
  addon_ids: string[];
  note: string;
};

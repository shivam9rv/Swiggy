"use client";

import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/store";

type Food = {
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

type Detail = {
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

export default function RestaurantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const detail = useQuery({ queryKey: ["restaurant", id], queryFn: () => api<Detail>(`/restaurants/${id}`) });
  const [pendingReplace, setPendingReplace] = useState<Food | null>(null);

  async function add(food: Food, replace = false) {
    if (!user) {
      router.push("/login");
      return;
    }
    try {
      await api("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          food_item_id: food.id,
          quantity: 1,
          variant_id: food.variants[0]?.id,
          addon_ids: [],
          replace_cart: replace,
        }),
      });
      setPendingReplace(null);
      toast.success(replace ? "Cart replaced" : "Added to cart");
    } catch (err) {
      const message = (err as Error).message;
      if (message.includes("CART_RESTAURANT_MISMATCH") || message.includes("another restaurant")) {
        setPendingReplace(food);
        toast.error("Your cart has items from another restaurant. Clear the cart to add this item.");
      } else toast.error(message);
    }
  }

  async function favourite() {
    if (!user) return router.push("/login");
    await api(`/wishlist?restaurant_id=${id}`, { method: "POST" });
    toast.success("Saved to favourites");
  }

  const r = detail.data?.restaurant;
  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8">
        {pendingReplace ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
            <p>Your cart can contain items from only one restaurant. Clear the current cart to add {pendingReplace.name}?</p>
            <div className="mt-3 flex gap-2">
              <Button onClick={() => add(pendingReplace, true)}>Replace cart</Button>
              <Button variant="outline" onClick={() => setPendingReplace(null)}>
                Keep current cart
              </Button>
            </div>
          </div>
        ) : null}
        {r ? (
          <section className="overflow-hidden rounded-3xl bg-white shadow-sm">
            <div className="h-56 bg-cover bg-center" style={{ backgroundImage: `url(${r.cover_image_url})` }} />
            <div className="space-y-2 p-6">
              <div className="flex items-center justify-between">
                <h1 className="text-3xl font-semibold">{r.name}</h1>
                <Badge>{r.avg_rating} ★</Badge>
              </div>
              <p className="text-muted-foreground">{r.description}</p>
              <p className="text-sm">
                {r.cuisines.map((c) => c.name).join(", ")} · {r.avg_prep_minutes} min · Delivery ₹{r.delivery_fee} · {r.opening_time}–{r.closing_time}
              </p>
              <p className="text-sm text-muted-foreground">
                {r.address_line} · {r.phone}
              </p>
              <Button variant="outline" onClick={favourite}>
                Favourite restaurant
              </Button>
            </div>
          </section>
        ) : null}

        <MenuBlock title="Bestsellers" items={detail.data?.bestsellers} onAdd={add} />
        <MenuBlock title="Special offers" items={detail.data?.offers} onAdd={add} />
        <MenuBlock title="Full menu" items={detail.data?.menu} onAdd={add} />

        <section>
          <h2 className="mb-3 text-2xl font-semibold">Ratings and reviews</h2>
          <div className="space-y-2">
            {detail.data?.reviews.map((rev) => (
              <Card key={rev.id}>
                <CardContent className="p-4">
                  {rev.rating} ★ {rev.comment}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}

function MenuBlock({ title, items, onAdd }: { title: string; items?: Food[]; onAdd: (f: Food) => void }) {
  if (!items?.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {items.map((food) => (
        <Card key={food.id}>
          <CardContent className="flex items-center justify-between gap-4 p-4">
            <div className="h-20 w-20 shrink-0 rounded-lg bg-cover bg-center" style={{ backgroundImage: `url(${food.images?.[0]?.url || ""})` }} />
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className={`h-3 w-3 rounded-sm ${food.is_veg ? "bg-green-600" : "bg-red-600"}`} />
                <h3 className="font-medium">{food.name}</h3>
                {!food.is_available ? <Badge variant="secondary">Unavailable</Badge> : null}
              </div>
              <p className="text-sm text-muted-foreground">{food.description}</p>
              <p className="text-sm">
                ₹{food.discounted_price || food.price}
                {food.discounted_price ? <span className="ml-2 text-muted-foreground line-through">₹{food.price}</span> : null}
              </p>
              {food.allergens ? <p className="text-xs text-muted-foreground">Allergens: {food.allergens}</p> : null}
              {food.variants.length ? <p className="text-xs">Customizations: {food.variants.map((v) => v.name).join(", ")}</p> : null}
              {food.addons.length ? <p className="text-xs">Add-ons: {food.addons.map((a) => a.name).join(", ")}</p> : null}
            </div>
            <Button disabled={!food.is_available} onClick={() => onAdd(food)}>
              Add
            </Button>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}

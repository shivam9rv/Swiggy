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
  const [choice, setChoice] = useState<Record<string, { quantity: number; variant_id?: string; addon_ids: string[]; note: string }>>({});

  function current(food: Food) {
    return choice[food.id] || { quantity: 1, variant_id: food.variants[0]?.id, addon_ids: [], note: "" };
  }

  async function add(food: Food, replace = false) {
    if (!user) {
      router.push("/login");
      return;
    }
    const selected = current(food);
    try {
      await api("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          food_item_id: food.id,
          quantity: selected.quantity,
          variant_id: selected.variant_id,
          addon_ids: selected.addon_ids,
          special_instructions: selected.note || null,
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

  async function favouriteDish(foodId: string) {
    if (!user) return router.push("/login");
    await api(`/wishlist?food_item_id=${foodId}`, { method: "POST" });
    toast.success("Dish saved to favourites");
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

        <MenuBlock title="Bestsellers" items={detail.data?.bestsellers} onAdd={add} choice={choice} setChoice={setChoice} onFavourite={favouriteDish} />
        <MenuBlock title="Special offers" items={detail.data?.offers} onAdd={add} choice={choice} setChoice={setChoice} onFavourite={favouriteDish} />
        <MenuBlock title="Full menu" items={detail.data?.menu} onAdd={add} choice={choice} setChoice={setChoice} onFavourite={favouriteDish} />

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

function MenuBlock({
  title,
  items,
  onAdd,
  choice,
  setChoice,
  onFavourite,
}: {
  title: string;
  items?: Food[];
  onAdd: (f: Food) => void;
  choice: Record<string, { quantity: number; variant_id?: string; addon_ids: string[]; note: string }>;
  setChoice: (value: Record<string, { quantity: number; variant_id?: string; addon_ids: string[]; note: string }>) => void;
  onFavourite: (id: string) => void;
}) {
  if (!items?.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {items.map((food) => {
        const selected = choice[food.id] || { quantity: 1, variant_id: food.variants[0]?.id, addon_ids: [], note: "" };
        return (
          <Card key={food.id}>
            <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
              <div className="h-20 w-20 shrink-0 rounded-lg bg-cover bg-center" style={{ backgroundImage: `url(${food.images?.[0]?.url || ""})` }} />
              <div className="flex-1 space-y-2">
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
                {food.variants.length ? (
                  <select
                    className="rounded-md border px-2 py-1 text-xs"
                    value={selected.variant_id || ""}
                    onChange={(e) => setChoice({ ...choice, [food.id]: { ...selected, variant_id: e.target.value } })}
                  >
                    {food.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} {Number(v.price_delta) ? `(+₹${v.price_delta})` : ""}
                      </option>
                    ))}
                  </select>
                ) : null}
                {food.addons.length ? (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {food.addons.map((addon) => (
                      <label key={addon.id} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={selected.addon_ids.includes(addon.id)}
                          onChange={(e) =>
                            setChoice({
                              ...choice,
                              [food.id]: {
                                ...selected,
                                addon_ids: e.target.checked ? [...selected.addon_ids, addon.id] : selected.addon_ids.filter((id) => id !== addon.id),
                              },
                            })
                          }
                        />
                        {addon.name} ₹{addon.price}
                      </label>
                    ))}
                  </div>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs">Qty</label>
                  <input
                    className="w-16 rounded-md border px-2 py-1 text-sm"
                    type="number"
                    min={1}
                    value={selected.quantity}
                    onChange={(e) => setChoice({ ...choice, [food.id]: { ...selected, quantity: Math.max(1, Number(e.target.value) || 1) } })}
                  />
                  <input
                    className="min-w-40 flex-1 rounded-md border px-2 py-1 text-sm"
                    placeholder="Special instructions"
                    value={selected.note}
                    onChange={(e) => setChoice({ ...choice, [food.id]: { ...selected, note: e.target.value } })}
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => onFavourite(food.id)}>
                  Favourite
                </Button>
                <Button disabled={!food.is_available} onClick={() => onAdd(food)}>
                  Add
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </section>
  );
}

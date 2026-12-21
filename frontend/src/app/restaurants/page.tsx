"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CustomerHeader } from "@/components/customer-header";
import { RestaurantCard, type Restaurant } from "@/components/restaurant-card";
import { api } from "@/lib/api";

function RestaurantsInner() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [cuisine, setCuisine] = useState(params.get("cuisine") || "");
  const [sort, setSort] = useState("popularity");
  const [veg, setVeg] = useState("");
  const [minRating, setMinRating] = useState("");
  const [offers, setOffers] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxTime, setMaxTime] = useState("");
  const query = useMemo(() => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (cuisine) sp.set("cuisine", cuisine);
    if (sort) sp.set("sort", sort);
    if (veg) sp.set("veg", veg);
    if (minRating) sp.set("min_rating", minRating);
    if (offers) sp.set("offers", offers);
    if (maxPrice) sp.set("max_cost_for_two", maxPrice);
    if (maxTime) sp.set("max_delivery_minutes", maxTime);
    return sp.toString();
  }, [q, cuisine, sort, veg, minRating, offers, maxPrice, maxTime]);
  const restaurants = useQuery({
    queryKey: ["restaurants", query],
    queryFn: () => api<Restaurant[]>(`/restaurants?${query}`),
  });
  const dishes = useQuery({
    queryKey: ["dishes", q],
    queryFn: () => api<{ id: string; name: string; restaurant_id: string; price: string; discounted_price?: string | null; images?: { url: string }[] }[]>(`/search/dishes?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length > 1,
  });
  const cuisines = useQuery({ queryKey: ["cuisines"], queryFn: () => api<{ slug: string; name: string }[]>("/cuisines") });

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
        <h1 className="text-3xl font-semibold">Restaurants</h1>
        <div className="grid gap-3 md:grid-cols-4">
          <input className="h-8 w-full rounded-lg border bg-white px-3 text-sm" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="rounded-md border px-3 py-2" value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
            <option value="">All cuisines</option>
            {cuisines.data?.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          <select className="rounded-md border px-3 py-2" value={veg} onChange={(e) => setVeg(e.target.value)}>
            <option value="">Veg & non-veg</option>
            <option value="true">Veg only</option>
            <option value="false">Non-veg</option>
          </select>
          <select className="rounded-md border px-3 py-2" value={minRating} onChange={(e) => setMinRating(e.target.value)}>
            <option value="">Any rating</option>
            <option value="4">4+</option>
            <option value="4.5">4.5+</option>
          </select>
          <select className="rounded-md border px-3 py-2" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="popularity">Popularity</option>
            <option value="rating">Rating</option>
            <option value="price">Price</option>
            <option value="delivery_time">Delivery time</option>
          </select>
          <select className="rounded-md border px-3 py-2" value={offers} onChange={(e) => setOffers(e.target.value)}>
            <option value="">Any offer</option>
            <option value="true">Offers only</option>
          </select>
          <select className="rounded-md border px-3 py-2" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
            <option value="">Any price</option>
            <option value="250">Under ₹250 for two</option>
            <option value="400">Under ₹400 for two</option>
          </select>
          <select className="rounded-md border px-3 py-2" value={maxTime} onChange={(e) => setMaxTime(e.target.value)}>
            <option value="">Any delivery time</option>
            <option value="20">Under 20 min</option>
            <option value="30">Under 30 min</option>
          </select>
        </div>
        {restaurants.isLoading ? <p className="text-sm text-muted-foreground">Loading restaurants…</p> : null}
        {restaurants.isError ? (
          <p className="rounded-lg bg-amber-50 p-3 text-sm">Could not load restaurants. {(restaurants.error as Error).message}</p>
        ) : null}
        {dishes.data?.length ? (
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Matching dishes</h2>
            <div className="grid gap-3 md:grid-cols-3">
              {dishes.data.map((d) => (
                <a key={d.id} href={`/restaurants/${d.restaurant_id}`} className="overflow-hidden rounded-xl border bg-white">
                  <div className="h-24 bg-cover bg-center" style={{ backgroundImage: `url(${d.images?.[0]?.url || ""})` }} />
                  <div className="p-3 text-sm">
                    <div className="font-medium">{d.name}</div>
                    <div>₹{d.discounted_price || d.price}</div>
                  </div>
                </a>
              ))}
            </div>
          </section>
        ) : null}
        <div className="grid gap-4 md:grid-cols-3">
          {restaurants.data?.map((r) => (
            <RestaurantCard key={r.id} restaurant={r} />
          ))}
        </div>
        {restaurants.data && restaurants.data.length === 0 ? <p className="text-sm text-muted-foreground">No restaurants match these filters.</p> : null}
      </main>
    </>
  );
}

export default function RestaurantsPage() {
  return (
    <Suspense>
      <RestaurantsInner />
    </Suspense>
  );
}

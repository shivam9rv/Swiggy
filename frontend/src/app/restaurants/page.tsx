"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CustomerHeader } from "@/components/customer-header";
import { RestaurantCard, type Restaurant } from "@/components/restaurant-card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

function RestaurantsInner() {
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [cuisine, setCuisine] = useState(params.get("cuisine") || "");
  const [sort, setSort] = useState("popularity");
  const [veg, setVeg] = useState("");
  const [minRating, setMinRating] = useState("");
  const query = useMemo(() => {
    const sp = new URLSearchParams();
    if (q) sp.set("q", q);
    if (cuisine) sp.set("cuisine", cuisine);
    if (sort) sp.set("sort", sort);
    if (veg) sp.set("veg", veg);
    if (minRating) sp.set("min_rating", minRating);
    return sp.toString();
  }, [q, cuisine, sort, veg, minRating]);
  const restaurants = useQuery({
    queryKey: ["restaurants", query],
    queryFn: () => api<Restaurant[]>(`/restaurants?${query}`),
  });
  const cuisines = useQuery({ queryKey: ["cuisines"], queryFn: () => api<{ slug: string; name: string }[]>("/cuisines") });

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
        <h1 className="text-3xl font-semibold">Restaurants</h1>
        <div className="grid gap-3 md:grid-cols-5">
          <Input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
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
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {restaurants.data?.map((r) => (
            <RestaurantCard key={r.id} restaurant={r} />
          ))}
        </div>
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

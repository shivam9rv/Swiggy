"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CustomerHeader } from "@/components/customer-header";
import { RestaurantCard, type Restaurant } from "@/components/restaurant-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useLocationStore } from "@/lib/store";
import { useRouter } from "next/navigation";
import { useState } from "react";

type HomeData = {
  banners: { id: string; title: string; image_url: string }[];
  popular: Restaurant[];
  top_rated: Restaurant[];
  nearby: Restaurant[];
  featured: Restaurant[];
  recently_viewed: Restaurant[];
  cuisines: { id: string; name: string; slug: string }[];
  trending_dishes: { id: string; name: string; restaurant_id: string; price: string; discounted_price?: string | null }[];
};

export default function HomePage() {
  const router = useRouter();
  const { cityName, setCity } = useLocationStore();
  const [q, setQ] = useState("");
  const cities = useQuery({ queryKey: ["cities"], queryFn: () => api<{ id: string; name: string }[]>("/cities") });
  const home = useQuery({ queryKey: ["home"], queryFn: () => api<HomeData>("/home") });

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-6xl space-y-10 px-4 py-8">
        <section className="overflow-hidden rounded-3xl bg-gradient-to-r from-orange-500 to-rose-500 p-8 text-white">
          <p className="text-sm uppercase tracking-wide">Hungry? We route it.</p>
          <h1 className="mt-2 max-w-xl text-4xl font-semibold">Order from the best restaurants around {cityName}.</h1>
          <div className="mt-6 flex flex-col gap-3 md:flex-row">
            <select
              className="rounded-lg bg-white px-3 py-2 text-foreground"
              onChange={(e) => {
                const city = cities.data?.find((c) => c.id === e.target.value);
                if (city) setCity(city.id, city.name);
              }}
            >
              {(cities.data || [{ id: "", name: cityName }]).map((c) => (
                <option key={c.id || c.name} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <form
              className="flex flex-1 gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                router.push(`/restaurants?q=${encodeURIComponent(q)}`);
              }}
            >
              <Input className="bg-white text-foreground" placeholder="Search restaurants and dishes" value={q} onChange={(e) => setQ(e.target.value)} />
              <Button type="submit" variant="secondary">
                Search
              </Button>
            </form>
          </div>
        </section>

        {home.data?.banners?.length ? (
          <section className="grid gap-4 md:grid-cols-2">
            {home.data.banners.map((b) => (
              <div key={b.id} className="rounded-2xl bg-cover bg-center p-8 text-white" style={{ backgroundImage: `linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)), url(${b.image_url})` }}>
                <h2 className="text-2xl font-semibold">{b.title}</h2>
              </div>
            ))}
          </section>
        ) : null}

        <Section title="Popular categories">
          <div className="flex flex-wrap gap-2">
            {home.data?.cuisines.map((c) => (
              <Link key={c.id} href={`/restaurants?cuisine=${c.slug}`} className="rounded-full border bg-white px-4 py-2 text-sm">
                {c.name}
              </Link>
            ))}
          </div>
        </Section>

        <RestaurantSection title="Popular restaurants" items={home.data?.popular} />
        <RestaurantSection title="Top rated" items={home.data?.top_rated} />
        <RestaurantSection title="Nearby restaurants" items={home.data?.nearby} />
        <RestaurantSection title="Exclusive offers" items={home.data?.featured} />
        {home.data?.recently_viewed?.length ? <RestaurantSection title="Recently viewed" items={home.data.recently_viewed} /> : null}

        <Section title="Trending dishes">
          <div className="grid gap-3 md:grid-cols-3">
            {home.data?.trending_dishes.map((d) => (
              <Link key={d.id} href={`/restaurants/${d.restaurant_id}`} className="rounded-xl border bg-white p-4">
                <div className="font-medium">{d.name}</div>
                <div className="text-sm text-muted-foreground">₹{d.discounted_price || d.price}</div>
              </Link>
            ))}
          </div>
        </Section>
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function RestaurantSection({ title, items }: { title: string; items?: Restaurant[] }) {
  if (!items?.length) return null;
  return (
    <Section title={title}>
      <div className="grid gap-4 md:grid-cols-3">
        {items.map((r) => (
          <RestaurantCard key={r.id} restaurant={r} />
        ))}
      </div>
    </Section>
  );
}

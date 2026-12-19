"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useState } from "react";
import { toast } from "sonner";

export default function ProfilePage() {
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api<{ full_name: string; email?: string; phone?: string; reward_points: number; referral_code?: string }>("/me/profile") });
  const addresses = useQuery({ queryKey: ["addresses"], queryFn: () => api<{ id: string; label: string; line1: string; city: string }[]>("/addresses") });
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => api<{ id: string; order_number: string; status: string; restaurant_id: string }[]>("/orders") });
  const payments = useQuery({ queryKey: ["payhist"], queryFn: () => api<{ id: string; amount: string; status: string; method: string }[]>("/payments/history") });
  const coupons = useQuery({ queryKey: ["coupons"], queryFn: () => api<{ code: string; description?: string }[]>("/coupons") });
  const tickets = useQuery({ queryKey: ["tickets"], queryFn: () => api<{ id: string; subject: string; status: string; messages?: { body: string }[] }[]>("/tickets") });
  const wishlist = useQuery({ queryKey: ["wishlist"], queryFn: () => api<{ restaurants: { id: string; name: string }[]; food_items: { id: string; name: string }[] }>("/wishlist") });
  const notifications = useQuery({ queryKey: ["notes"], queryFn: () => api<{ id: string; title: string; body: string }[]>("/notifications") });
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("Order issue");
  const [body, setBody] = useState("");
  const [addr, setAddr] = useState({ line1: "", city: "Ahmedabad", pincode: "380009", lat: "23.0225", lng: "72.5714" });
  const [review, setReview] = useState({ order_id: "", rating: "5", comment: "" });

  async function createTicket() {
    await api("/tickets", { method: "POST", body: JSON.stringify({ subject, body }) });
    toast.success("Ticket created");
    tickets.refetch();
  }

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold">Profile</h1>
        <Card>
          <CardContent className="space-y-2 p-4">
            <p>{profile.data?.full_name}</p>
            <p>{profile.data?.email}</p>
            <p>{profile.data?.phone}</p>
            <p>Rewards: {profile.data?.reward_points}</p>
            <p>Referral: {profile.data?.referral_code}</p>
            <div className="flex gap-2">
              <Input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} />
              <Input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <Button onClick={() => api("/me/profile", { method: "PATCH", body: JSON.stringify({ full_name: name || profile.data?.full_name, phone: phone || profile.data?.phone }) }).then(() => { toast.success("Saved"); profile.refetch(); })}>
                Save
              </Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4">
            <h2 className="font-medium">Saved addresses</h2>
            {addresses.data?.map((a) => (
              <div key={a.id} className="flex justify-between text-sm">
                <span>
                  {a.label}: {a.line1}, {a.city}
                </span>
                <Button size="sm" variant="outline" onClick={() => api(`/addresses/${a.id}`, { method: "DELETE" }).then(() => addresses.refetch())}>
                  Delete
                </Button>
              </div>
            ))}
            <div className="grid gap-2 md:grid-cols-2">
              <Input placeholder="Line 1" value={addr.line1} onChange={(e) => setAddr({ ...addr, line1: e.target.value })} />
              <Input placeholder="City" value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} />
            </div>
            <Button onClick={() => api("/addresses", { method: "POST", body: JSON.stringify({ ...addr, label: "Other", lat: Number(addr.lat), lng: Number(addr.lng) }) }).then(() => addresses.refetch())}>Add address</Button>
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Link href="/orders">
            <Button variant="outline">Order history and reorder</Button>
          </Link>
          <Link href="/cart">
            <Button variant="outline">Cart</Button>
          </Link>
        </div>
        <Card>
          <CardContent className="space-y-2 p-4">
            <h2 className="font-medium">Reviews and ratings</h2>
            <select className="w-full rounded-md border px-3 py-2 text-sm" value={review.order_id} onChange={(e) => setReview({ ...review, order_id: e.target.value })}>
              <option value="">Delivered order</option>
              {orders.data?.filter((o) => o.status === "delivered").map((o) => (
                <option key={o.id} value={o.id}>
                  {o.order_number}
                </option>
              ))}
            </select>
            <Input value={review.rating} onChange={(e) => setReview({ ...review, rating: e.target.value })} />
            <Input placeholder="Comment" value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} />
            <Button onClick={() => api("/reviews", { method: "POST", body: JSON.stringify({ order_id: review.order_id, rating: Number(review.rating), comment: review.comment }) }).then(() => toast.success("Review submitted")).catch((e) => toast.error(e.message))}>
              Submit review
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="font-medium">Favourites</h2>
            <p className="text-sm">Restaurants: {wishlist.data?.restaurants.map((r) => r.name).join(", ") || "None yet"}</p>
            <p className="text-sm">Dishes: {wishlist.data?.food_items.map((f) => f.name).join(", ") || "None yet"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="font-medium">Payment history</h2>
            {payments.data?.map((p) => (
              <p key={p.id} className="text-sm">
                {p.method} · ₹{p.amount} · {p.status}
              </p>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="font-medium">Coupons and rewards</h2>
            {coupons.data?.map((c) => (
              <p key={c.code} className="text-sm">
                {c.code} — {c.description}
              </p>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="font-medium">Notifications</h2>
            {notifications.data?.map((n) => (
              <p key={n.id} className="text-sm">
                {n.title}: {n.body}
              </p>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4">
            <h2 className="font-medium">Support tickets</h2>
            {tickets.data?.map((t) => (
              <div key={t.id} className="text-sm">
                <p>
                  {t.subject} · {t.status}
                </p>
                {t.messages?.map((m, i) => (
                  <p key={i} className="text-muted-foreground">
                    {m.body}
                  </p>
                ))}
              </div>
            ))}
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
            <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Describe the issue" />
            <Button onClick={createTicket}>Submit ticket</Button>
          </CardContent>
        </Card>
      </main>
    </>
  );
}

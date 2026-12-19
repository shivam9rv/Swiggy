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
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => api<{ full_name: string; email?: string; reward_points: number; referral_code?: string }>("/me/profile") });
  const payments = useQuery({ queryKey: ["payhist"], queryFn: () => api<{ id: string; amount: string; status: string; method: string }[]>("/payments/history") });
  const coupons = useQuery({ queryKey: ["coupons"], queryFn: () => api<{ code: string; description?: string }[]>("/coupons") });
  const tickets = useQuery({ queryKey: ["tickets"], queryFn: () => api<{ id: string; subject: string; status: string }[]>("/tickets") });
  const wishlist = useQuery({ queryKey: ["wishlist"], queryFn: () => api<{ restaurants: string[]; food_items: string[] }>("/wishlist") });
  const [subject, setSubject] = useState("Order issue");
  const [body, setBody] = useState("");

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
          <CardContent className="space-y-1 p-4">
            <p>{profile.data?.full_name}</p>
            <p>{profile.data?.email}</p>
            <p>Rewards: {profile.data?.reward_points}</p>
            <p>Referral: {profile.data?.referral_code}</p>
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Link href="/orders"><Button variant="outline">Order history</Button></Link>
          <Link href="/cart"><Button variant="outline">Cart</Button></Link>
        </div>
        <Card>
          <CardContent className="p-4">
            <h2 className="font-medium">Favourites</h2>
            <p className="text-sm">Restaurants: {wishlist.data?.restaurants.length || 0}</p>
            <p className="text-sm">Dishes: {wishlist.data?.food_items.length || 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="font-medium">Payment history</h2>
            {payments.data?.map((p) => (
              <p key={p.id} className="text-sm">{p.method} · ₹{p.amount} · {p.status}</p>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <h2 className="font-medium">Coupons</h2>
            {coupons.data?.map((c) => (
              <p key={c.code} className="text-sm">{c.code} — {c.description}</p>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4">
            <h2 className="font-medium">Support tickets</h2>
            {tickets.data?.map((t) => (
              <p key={t.id} className="text-sm">{t.subject} · {t.status}</p>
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

"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/store";
import Link from "next/link";

export default function RestaurantDashboard() {
  const user = useAuth((s) => s.user);
  const dash = useQuery({ queryKey: ["rdash"], queryFn: () => api<Record<string, unknown>>("/restaurant/dashboard") });
  const orders = useQuery({
    queryKey: ["rorders"],
    queryFn: () => api<{ id: string; order_number: string; status: string; total_amount: string; delivery_instructions?: string }[]>("/restaurant/orders"),
    refetchInterval: 4000,
  });
  const menu = useQuery({ queryKey: ["rmenu"], queryFn: () => api<{ items: { id: string; name: string; price: string; is_available: boolean }[] }>("/restaurant/menu") });
  const finance = useQuery({ queryKey: ["rfin"], queryFn: () => api<Record<string, string>>("/restaurant/finance") });
  const analytics = useQuery({ queryKey: ["ran"], queryFn: () => api<Record<string, unknown>>("/restaurant/analytics") });
  const me = useQuery({ queryKey: ["rme"], queryFn: () => api<{ name: string; temporarily_closed: boolean; verification_status: string }>("/restaurant/me") });
  const [item, setItem] = useState({ name: "", price: "199", description: "" });

  async function act(path: string) {
    try {
      await api(path, { method: "POST" });
      orders.refetch();
      dash.refetch();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function addItem() {
    await api("/restaurant/items", { method: "POST", body: JSON.stringify({ ...item, price: Number(item.price), is_veg: true }) });
    menu.refetch();
  }

  if (!user) {
    return (
      <main className="p-8">
        <Link href="/login">Login as restaurant</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold">Restaurant dashboard</h1>
        <Link href="/">Customer site</Link>
      </div>
      <p className="text-sm text-muted-foreground">
        {me.data?.name} · {me.data?.verification_status}
      </p>
      <div className="grid gap-3 md:grid-cols-4">
        {["total_orders", "todays_orders", "revenue", "pending_orders", "completed_orders", "cancelled_orders", "average_order_value", "rating"].map((k) => (
          <Card key={k}>
            <CardHeader>
              <CardTitle className="text-sm">{k.replaceAll("_", " ")}</CardTitle>
            </CardHeader>
            <CardContent>{String(dash.data?.[k] ?? "—")}</CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Live orders</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {orders.data?.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3">
              <div>
                <div className="font-medium">{o.order_number}</div>
                <div className="text-sm">{o.status} · ₹{o.total_amount}</div>
                <div className="text-xs text-muted-foreground">{o.delivery_instructions}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => api(`/restaurant/orders/${o.id}/accept`, { method: "POST", body: JSON.stringify({ prep_minutes: 20 }) }).then(() => { orders.refetch(); dash.refetch(); })}>
                  Accept
                </Button>
                <Button size="sm" variant="outline" onClick={() => act(`/restaurant/orders/${o.id}/reject`)}>
                  Reject
                </Button>
                <Button size="sm" variant="secondary" onClick={() => act(`/restaurant/orders/${o.id}/preparing`)}>
                  Preparing
                </Button>
                <Button size="sm" onClick={() => act(`/restaurant/orders/${o.id}/ready`)}>
                  Ready
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Menu</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex gap-2">
            <Input placeholder="Item name" value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} />
            <Input placeholder="Price" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} />
            <Button onClick={addItem}>Add item</Button>
          </div>
          {menu.data?.items.map((i) => (
            <div key={i.id} className="flex justify-between text-sm">
              <span>
                {i.name} · ₹{i.price}
              </span>
              <Button size="sm" variant="outline" onClick={() => api(`/restaurant/items/${i.id}/availability?available=${!i.is_available}`, { method: "POST" }).then(() => menu.refetch())}>
                {i.is_available ? "Mark unavailable" : "Mark available"}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Finance and analytics</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p>Sales: ₹{finance.data?.total_sales}</p>
          <p>Commission: ₹{finance.data?.commission_deductions}</p>
          <p>Daily sales: {String(analytics.data?.daily_sales ?? "")}</p>
          <a className="underline" href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/restaurant/finance/report.csv`}>
            Download CSV report
          </a>
        </CardContent>
      </Card>
    </main>
  );
}

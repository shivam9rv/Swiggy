"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import Link from "next/link";

export default function AdminDashboard() {
  const overview = useQuery({ queryKey: ["aov"], queryFn: () => api<Record<string, unknown>>("/admin/overview") });
  const customers = useQuery({ queryKey: ["acust"], queryFn: () => api<{ id: string; full_name: string; email?: string; is_suspended: boolean }[]>("/admin/customers") });
  const restaurants = useQuery({ queryKey: ["arest"], queryFn: () => api<{ id: string; name: string; verification_status: string }[]>("/admin/restaurants") });
  const partners = useQuery({ queryKey: ["apart"], queryFn: () => api<{ id: string; full_name?: string; approval_status: string }[]>("/admin/partners") });
  const orders = useQuery({ queryKey: ["aord"], queryFn: () => api<{ id: string; order_number: string; status: string; total_amount: string }[]>("/admin/orders") });
  const finance = useQuery({ queryKey: ["afin"], queryFn: () => api<Record<string, unknown>>("/admin/finance") });
  const tickets = useQuery({ queryKey: ["atik"], queryFn: () => api<{ id: string; subject: string; status: string }[]>("/admin/tickets") });
  const [coupon, setCoupon] = useState("FESTIVE10");
  const [setting, setSetting] = useState({ key: "platform_fee", value: "6.00" });

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex justify-between">
        <h1 className="text-3xl font-semibold">Admin dashboard</h1>
        <Link href="/">Customer site</Link>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        {overview.data &&
          Object.entries(overview.data).map(([k, v]) => (
            <Card key={k}>
              <CardHeader>
                <CardTitle className="text-xs">{k.replaceAll("_", " ")}</CardTitle>
              </CardHeader>
              <CardContent>{String(v)}</CardContent>
            </Card>
          ))}
      </div>
      <Card>
        <CardHeader><CardTitle>Customers</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {customers.data?.map((c) => (
            <div key={c.id} className="flex justify-between">
              <span>{c.full_name} · {c.email}</span>
              <Button size="sm" variant="outline" onClick={() => api(`/admin/customers/${c.id}`, { method: "PATCH", body: JSON.stringify({ is_suspended: !c.is_suspended }) }).then(() => customers.refetch())}>
                {c.is_suspended ? "Unsuspend" : "Suspend"}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Restaurants</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {restaurants.data?.map((r) => (
            <div key={r.id} className="flex justify-between">
              <span>{r.name} · {r.verification_status}</span>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => api(`/admin/restaurants/${r.id}/approve`, { method: "POST" }).then(() => restaurants.refetch())}>Approve</Button>
                <Button size="sm" variant="outline" onClick={() => api(`/admin/restaurants/${r.id}/suspend`, { method: "POST" }).then(() => restaurants.refetch())}>Suspend</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Delivery partners</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {partners.data?.map((p) => (
            <div key={p.id} className="flex justify-between">
              <span>{p.full_name} · {p.approval_status}</span>
              <Button size="sm" onClick={() => api(`/admin/partners/${p.id}/approve`, { method: "POST" }).then(() => partners.refetch())}>Approve</Button>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Orders</CardTitle></CardHeader>
        <CardContent className="space-y-1 text-sm">
          {orders.data?.map((o) => (
            <div key={o.id} className="flex justify-between">
              <span>{o.order_number} · {o.status}</span>
              <Button size="sm" variant="outline" onClick={() => api(`/admin/orders/${o.id}/refund?reason=Admin`, { method: "POST" }).then(() => toast.success("Refund attempted")).catch((e) => toast.error(e.message))}>
                Refund
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Finance</CardTitle></CardHeader>
        <CardContent className="text-sm">
          <pre className="whitespace-pre-wrap">{JSON.stringify(finance.data, null, 2)}</pre>
          <Button className="mt-2" onClick={() => api("/admin/settlements/run", { method: "POST" }).then(() => finance.refetch())}>Run settlements</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Marketing and configuration</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <div className="flex gap-2">
            <Input value={coupon} onChange={(e) => setCoupon(e.target.value)} />
            <Button onClick={() => api("/admin/coupons", { method: "POST", body: JSON.stringify({ code: coupon, discount_type: "percent", discount_value: 10, min_order_value: 199 }) }).then(() => toast.success("Coupon created"))}>
              Create coupon
            </Button>
          </div>
          <div className="flex gap-2">
            <Input value={setting.key} onChange={(e) => setSetting({ ...setting, key: e.target.value })} />
            <Input value={setting.value} onChange={(e) => setSetting({ ...setting, value: e.target.value })} />
            <Button onClick={() => api("/admin/settings", { method: "POST", body: JSON.stringify(setting) }).then(() => toast.success("Saved"))}>Save setting</Button>
          </div>
          <a className="text-sm underline" href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/admin/reports/orders.csv`}>Export CSV</a>
          {" · "}
          <a className="text-sm underline" href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/admin/reports/orders.pdf`}>Export PDF</a>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Support tickets</CardTitle></CardHeader>
        <CardContent className="text-sm">
          {tickets.data?.map((t) => (
            <p key={t.id}>{t.subject} · {t.status}</p>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}

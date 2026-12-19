"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, downloadFile } from "@/lib/api";
import { useAuth } from "@/lib/store";
import Link from "next/link";

type MenuItem = {
  id: string;
  name: string;
  description?: string | null;
  price: string;
  discounted_price?: string | null;
  is_available: boolean;
  is_veg: boolean;
  category_id?: string | null;
};
type Order = {
  id: string;
  order_number: string;
  status: string;
  total_amount: string;
  delivery_instructions?: string | null;
  special_instructions?: string | null;
  customer_name?: string | null;
  items: {
    name: string;
    quantity: number;
    variant_name?: string | null;
    special_instructions?: string | null;
    customizations?: { addon_name: string }[];
  }[];
};

export default function RestaurantDashboard() {
  const user = useAuth((s) => s.user);
  const dash = useQuery({ queryKey: ["rdash"], queryFn: () => api<Record<string, unknown>>("/restaurant/dashboard") });
  const orders = useQuery({ queryKey: ["rorders"], queryFn: () => api<Order[]>("/restaurant/orders"), refetchInterval: 4000 });
  const menu = useQuery({
    queryKey: ["rmenu"],
    queryFn: () => api<{ categories: { id: string; name: string }[]; items: MenuItem[]; addons: { id: string; name: string; price: string }[] }>("/restaurant/menu"),
  });
  const finance = useQuery({ queryKey: ["rfin"], queryFn: () => api<Record<string, unknown>>("/restaurant/finance") });
  const analytics = useQuery({ queryKey: ["ran"], queryFn: () => api<Record<string, unknown>>("/restaurant/analytics") });
  const me = useQuery({
    queryKey: ["rme"],
    queryFn: () => api<{ name: string; description?: string; phone: string; address_line: string; temporarily_closed: boolean; is_open: boolean; is_accepting_orders?: boolean; verification_status: string; opening_time: string; closing_time: string }>("/restaurant/me"),
    retry: false,
  });
  const cities = useQuery({ queryKey: ["cities"], queryFn: () => api<{ id: string; name: string }[]>("/cities") });
  const [reg, setReg] = useState({ name: "", phone: "", address_line: "", description: "", city_id: "", lat: "23.0225", lng: "72.5714" });
  const docs = useQuery({ queryKey: ["rdocs"], queryFn: () => api<{ id: string; doc_type: string; status: string }[]>("/restaurant/documents") });
  const [item, setItem] = useState({ name: "", price: "199", description: "", discounted_price: "", is_veg: true, allergens: "", image_url: "" });
  const [category, setCategory] = useState("");
  const [addon, setAddon] = useState({ name: "", price: "30" });
  const [variant, setVariant] = useState({ itemId: "", name: "Large", price_delta: "40" });
  const [profile, setProfile] = useState({ description: "", phone: "", address_line: "", opening_time: "09:00", closing_time: "23:00", cover_image_url: "" });
  const [prep, setPrep] = useState("20");
  const [docType, setDocType] = useState("fssai");
  const [file, setFile] = useState<File | null>(null);

  async function refreshOrders() {
    await Promise.all([orders.refetch(), dash.refetch()]);
  }

  if (!user) {
    return (
      <main className="p-8">
        <Link href="/login">Login as restaurant</Link>
      </main>
    );
  }

  if (me.isError) {
    return (
      <DashboardShell title="Restaurant registration" links={[]}>
        <Card>
          <CardHeader>
            <CardTitle>Register your restaurant</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Input placeholder="Restaurant name" value={reg.name} onChange={(e) => setReg({ ...reg, name: e.target.value })} />
            <Input placeholder="Phone" value={reg.phone} onChange={(e) => setReg({ ...reg, phone: e.target.value })} />
            <Input placeholder="Address in Ahmedabad" value={reg.address_line} onChange={(e) => setReg({ ...reg, address_line: e.target.value })} />
            <Input placeholder="Description" value={reg.description} onChange={(e) => setReg({ ...reg, description: e.target.value })} />
            <select className="rounded-md border px-3 py-2" value={reg.city_id} onChange={(e) => setReg({ ...reg, city_id: e.target.value })}>
              <option value="">Select city</option>
              {cities.data?.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <Button
              onClick={() =>
                api("/restaurant/register", {
                  method: "POST",
                  body: JSON.stringify({ ...reg, city_id: reg.city_id || cities.data?.[0]?.id, lat: Number(reg.lat), lng: Number(reg.lng) }),
                }).then(() => me.refetch())
              }
            >
              Submit for admin approval
            </Button>
          </CardContent>
        </Card>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Restaurant dashboard"
      links={[
        { href: "#overview", label: "Overview" },
        { href: "#orders", label: "Orders" },
        { href: "#menu", label: "Menu" },
        { href: "#profile", label: "Profile" },
        { href: "#finance", label: "Finance" },
      ]}
    >
      <p className="text-sm text-muted-foreground">
        {me.data?.name} · {me.data?.verification_status}
      </p>
      <section id="overview" className="grid gap-3 md:grid-cols-4">
        {["total_orders", "todays_orders", "revenue", "pending_orders", "completed_orders", "cancelled_orders", "average_order_value", "rating"].map((k) => (
          <Card key={k}>
            <CardHeader>
              <CardTitle className="text-sm capitalize">{k.replaceAll("_", " ")}</CardTitle>
            </CardHeader>
            <CardContent>{String(dash.data?.[k] ?? "—")}</CardContent>
          </Card>
        ))}
      </section>
      <Card>
        <CardHeader>
          <CardTitle>Revenue chart</CardTitle>
        </CardHeader>
        <CardContent>
          <RevenueChart points={(dash.data?.revenue_chart as { date: string; revenue: number }[]) || []} />
        </CardContent>
      </Card>

      <Card id="orders">
        <CardHeader>
          <CardTitle>Order management</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-2">
            <Input className="w-28" value={prep} onChange={(e) => setPrep(e.target.value)} />
            <span className="text-sm">prep minutes</span>
          </div>
          {orders.data?.map((o) => (
            <div key={o.id} className="space-y-2 rounded border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{o.order_number}</div>
                  <div className="text-sm capitalize">{o.status.replaceAll("_", " ")} · ₹{o.total_amount}</div>
                  <div className="text-xs text-muted-foreground">{o.customer_name}</div>
                  {o.delivery_instructions ? <div className="text-xs text-muted-foreground">Delivery instructions: {o.delivery_instructions}</div> : null}
                  {o.special_instructions ? <div className="text-xs text-muted-foreground">Special instructions: {o.special_instructions}</div> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {["restaurant_notified", "payment_confirmed", "placed"].includes(o.status) ? (
                    <>
                      <Button size="sm" onClick={() => api(`/restaurant/orders/${o.id}/accept`, { method: "POST", body: JSON.stringify({ prep_minutes: Number(prep) }) }).then(refreshOrders).catch((e) => toast.error(e.message))}>Accept</Button>
                      <Button size="sm" variant="outline" onClick={() => api(`/restaurant/orders/${o.id}/reject`, { method: "POST" }).then(refreshOrders).catch((e) => toast.error(e.message))}>Reject</Button>
                    </>
                  ) : null}
                  {o.status === "accepted" ? (
                    <Button size="sm" variant="secondary" onClick={() => api(`/restaurant/orders/${o.id}/preparing`, { method: "POST" }).then(refreshOrders).catch((e) => toast.error(e.message))}>Preparing</Button>
                  ) : null}
                  {o.status === "preparing" ? (
                    <Button size="sm" onClick={() => api(`/restaurant/orders/${o.id}/ready`, { method: "POST" }).then(refreshOrders).catch((e) => toast.error(e.message))}>Ready</Button>
                  ) : null}
                </div>
              </div>
              <div className="space-y-1 text-xs">
                {o.items?.map((i, idx) => (
                  <p key={`${o.id}-${idx}`}>
                    {i.quantity}× {i.name}
                    {i.variant_name ? ` · ${i.variant_name}` : ""}
                    {i.customizations?.length ? ` · ${i.customizations.map((c) => c.addon_name).join(", ")}` : ""}
                    {i.special_instructions ? ` · ${i.special_instructions}` : ""}
                  </p>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card id="menu">
        <CardHeader>
          <CardTitle>Menu management</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input placeholder="New category" value={category} onChange={(e) => setCategory(e.target.value)} />
            <Button onClick={() => api("/restaurant/categories", { method: "POST", body: JSON.stringify({ name: category }) }).then(() => { setCategory(""); menu.refetch(); })}>Add category</Button>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            <Input placeholder="Item name" value={item.name} onChange={(e) => setItem({ ...item, name: e.target.value })} />
            <Input placeholder="Price" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} />
            <Input placeholder="Discounted price" value={item.discounted_price} onChange={(e) => setItem({ ...item, discounted_price: e.target.value })} />
            <Input placeholder="Allergens" value={item.allergens} onChange={(e) => setItem({ ...item, allergens: e.target.value })} />
            <Input placeholder="Image URL" value={item.image_url} onChange={(e) => setItem({ ...item, image_url: e.target.value })} />
            <Textarea placeholder="Description" value={item.description} onChange={(e) => setItem({ ...item, description: e.target.value })} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={item.is_veg} onChange={(e) => setItem({ ...item, is_veg: e.target.checked })} />
              Vegetarian
            </label>
          </div>
          <Button
            onClick={() =>
              api("/restaurant/items", {
                method: "POST",
                body: JSON.stringify({
                  ...item,
                  price: Number(item.price),
                  discounted_price: item.discounted_price ? Number(item.discounted_price) : null,
                  category_id: menu.data?.categories[0]?.id,
                }),
              }).then(() => menu.refetch())
            }
          >
            Add item
          </Button>
          <div className="flex gap-2">
            <select className="rounded-md border px-3 py-2 text-sm" value={variant.itemId} onChange={(e) => setVariant({ ...variant, itemId: e.target.value })}>
              <option value="">Customization item</option>
              {menu.data?.items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <Input placeholder="Variant" value={variant.name} onChange={(e) => setVariant({ ...variant, name: e.target.value })} />
            <Input placeholder="Price delta" value={variant.price_delta} onChange={(e) => setVariant({ ...variant, price_delta: e.target.value })} />
            <Button variant="outline" onClick={() => api(`/restaurant/items/${variant.itemId}/variants`, { method: "POST", body: JSON.stringify({ name: variant.name, price_delta: Number(variant.price_delta) }) }).then(() => menu.refetch())}>
              Add customization
            </Button>
          </div>
          <div className="flex gap-2">
            <Input placeholder="Addon name" value={addon.name} onChange={(e) => setAddon({ ...addon, name: e.target.value })} />
            <Input placeholder="Addon price" value={addon.price} onChange={(e) => setAddon({ ...addon, price: e.target.value })} />
            <Button variant="outline" onClick={() => api("/restaurant/addons", { method: "POST", body: JSON.stringify({ name: addon.name, price: Number(addon.price) }) }).then(() => menu.refetch())}>
              Add add-on
            </Button>
          </div>
          {menu.data?.items.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm">
              <span>
                {i.is_veg ? "Veg" : "Non-veg"} · {i.name} · ₹{i.discounted_price || i.price}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => api(`/restaurant/items/${i.id}`, { method: "PATCH", body: JSON.stringify({ name: i.name, description: i.description, price: Number(i.price), discounted_price: i.discounted_price ? Number(i.discounted_price) : null, is_veg: i.is_veg }) }).then(() => toast.success("Saved"))}>
                  Save
                </Button>
                <Button size="sm" variant="outline" onClick={() => api(`/restaurant/items/${i.id}/availability?available=${!i.is_available}`, { method: "POST" }).then(() => menu.refetch())}>
                  {i.is_available ? "Mark unavailable" : "Mark available"}
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card id="profile">
        <CardHeader>
          <CardTitle>Restaurant profile</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 md:grid-cols-2">
          <Input placeholder="Phone" defaultValue={me.data?.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
          <Input placeholder="Address" defaultValue={me.data?.address_line} onChange={(e) => setProfile({ ...profile, address_line: e.target.value })} />
          <Input placeholder="Opens" defaultValue={me.data?.opening_time?.slice(0, 5)} onChange={(e) => setProfile({ ...profile, opening_time: e.target.value })} />
          <Input placeholder="Closes" defaultValue={me.data?.closing_time?.slice(0, 5)} onChange={(e) => setProfile({ ...profile, closing_time: e.target.value })} />
          <Textarea placeholder="Description" defaultValue={me.data?.description} onChange={(e) => setProfile({ ...profile, description: e.target.value })} />
          <Input placeholder="Cover image URL" value={profile.cover_image_url} onChange={(e) => setProfile({ ...profile, cover_image_url: e.target.value })} />
          <div className="flex gap-2">
            <Input value={docType} onChange={(e) => setDocType(e.target.value)} />
            <Input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <Button
              variant="outline"
              onClick={async () => {
                if (!file) return;
                const body = new FormData();
                body.append("file", file);
                await api(`/restaurant/documents?doc_type=${encodeURIComponent(docType)}`, { method: "POST", body });
                docs.refetch();
              }}
            >
              Upload document
            </Button>
          </div>
          {docs.data?.map((d) => (
            <p key={d.id} className="text-sm">
              {d.doc_type} · {d.status}
            </p>
          ))}
          <div className="flex gap-2">
            <Button onClick={() => api("/restaurant/me", { method: "PATCH", body: JSON.stringify(Object.fromEntries(Object.entries(profile).filter(([, v]) => v))) }).then(() => { toast.success("Profile updated"); me.refetch(); })}>Save profile</Button>
            <Button variant="outline" onClick={() => api("/restaurant/me", { method: "PATCH", body: JSON.stringify({ temporarily_closed: !me.data?.temporarily_closed }) }).then(() => me.refetch())}>
              {me.data?.temporarily_closed ? "Reopen restaurant" : "Temporarily close"}
            </Button>
            <Button variant="outline" onClick={() => api("/restaurant/me", { method: "PATCH", body: JSON.stringify({ is_accepting_orders: !(me.data?.is_accepting_orders ?? true) }) }).then(() => me.refetch())}>
              {me.data?.is_accepting_orders === false ? "Resume delivery" : "Pause delivery"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card id="finance">
        <CardHeader>
          <CardTitle>Finance and analytics</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm md:grid-cols-2">
          <p>Sales: ₹{String(finance.data?.total_sales ?? "")}</p>
          <p>Commission: ₹{String(finance.data?.commission_deductions ?? "")}</p>
          <p>Taxes: ₹{String(finance.data?.taxes ?? "")}</p>
          <p>Daily sales: ₹{String(analytics.data?.daily_sales ?? "")}</p>
          <p>Weekly sales: ₹{String(analytics.data?.weekly_sales ?? "")}</p>
          <p>Monthly sales: ₹{String(analytics.data?.monthly_sales ?? "")}</p>
          <p>Cancellations: {String(analytics.data?.cancellations ?? "")}</p>
          <div>
            <p className="font-medium">Bestsellers</p>
            {((analytics.data?.bestsellers as { name: string; qty: number }[]) || []).map((row) => (
              <p key={row.name}>{row.name} · {row.qty}</p>
            ))}
          </div>
          <div>
            <p className="font-medium">Low performing</p>
            {((analytics.data?.low_performing as { name: string; qty: number }[]) || []).length
              ? ((analytics.data?.low_performing as { name: string; qty: number }[]) || []).map((row) => (
                  <p key={row.name}>{row.name} · {row.qty}</p>
                ))
              : <p>No low-performing items yet.</p>}
          </div>
          <div>
            <p className="font-medium">Peak hours</p>
            {((analytics.data?.peak_hours as { hour: number; orders: number }[]) || []).map((row) => (
              <p key={row.hour}>{row.hour}:00 · {row.orders} {row.orders === 1 ? "order" : "orders"}</p>
            ))}
          </div>
          <div>
            <p className="font-medium">Feedback</p>
            {((analytics.data?.feedback as { rating: number; comment?: string }[]) || []).length
              ? ((analytics.data?.feedback as { rating: number; comment?: string }[]) || []).map((row, i) => (
                  <p key={i}>{row.rating} ★ {row.comment}</p>
                ))
              : <p>No feedback yet.</p>}
          </div>
          <div>
            <p className="font-medium">Settlements</p>
            {((finance.data?.settlements as { id: string; status: string; net_payout: string }[]) || []).length
              ? ((finance.data?.settlements as { id: string; status: string; net_payout: string }[]) || []).map((row) => (
                  <p key={row.id}>{row.status} · net ₹{row.net_payout}</p>
                ))
              : <p>No settlements yet.</p>}
          </div>
          <Button variant="outline" onClick={() => downloadFile("/restaurant/finance/report.csv", "restaurant-report.csv")}>Download CSV report</Button>
          {orders.data?.filter((o) => o.status === "delivered").slice(0, 3).map((o) => (
            <Button key={o.id} variant="outline" onClick={() => api(`/restaurant/invoices/${o.id}`).then((inv) => toast.success(`Invoice ${(inv as { invoice_number: string }).invoice_number}`))}>
              Invoice {o.order_number}
            </Button>
          ))}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

function RevenueChart({ points }: { points: { date: string; revenue: number }[] }) {
  if (!points.length) return <p className="text-sm text-muted-foreground">No delivered sales yet.</p>;
  const max = Math.max(...points.map((p) => p.revenue), 1);
  const width = Math.max(360, points.length * 80);
  const height = 180;
  const chartHeight = 130;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-48 w-full" role="img" aria-label="Revenue chart">
      <line x1="36" y1="10" x2="36" y2={chartHeight} stroke="#cbd5e1" />
      <line x1="36" y1={chartHeight} x2={width - 10} y2={chartHeight} stroke="#cbd5e1" />
      <text x="4" y="18" fontSize="10" fill="#64748b">
        ₹{Math.round(max)}
      </text>
      {points.map((point, index) => {
        const barHeight = Math.max(8, (point.revenue / max) * (chartHeight - 20));
        const x = 56 + index * 80;
        const y = chartHeight - barHeight;
        return (
          <g key={point.date}>
            <rect x={x} y={y} width="36" height={barHeight} rx="4" fill="#f97316" />
            <text x={x + 18} y={y - 6} textAnchor="middle" fontSize="10" fill="#334155">
              ₹{point.revenue}
            </text>
            <text x={x + 18} y={chartHeight + 16} textAnchor="middle" fontSize="10" fill="#64748b">
              {point.date.slice(5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

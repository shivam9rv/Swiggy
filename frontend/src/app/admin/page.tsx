"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, downloadFile } from "@/lib/api";
import { useAuth } from "@/lib/store";
import Link from "next/link";

type Customer = { id: string; full_name: string; email?: string; phone?: string; is_suspended: boolean };
type Restaurant = { id: string; name: string; verification_status: string; commission_percent?: string; avg_rating: string; is_featured?: boolean };
type Partner = { id: string; full_name?: string; approval_status: string; is_online: boolean; phone?: string; vehicle_number?: string };
type Order = { id: string; order_number: string; status: string; payment_status: string; total_amount: string; restaurant_name?: string; delayed?: boolean; address?: { line1: string; city: string } | null; timeline?: { to_status: string; note?: string | null }[] };
type Ticket = { id: string; subject: string; status: string; messages?: { body: string }[] };
type Finance = {
  platform_revenue: string;
  gmv: string;
  restaurant_commissions: string;
  delivery_charges: string;
  platform_fees: string;
  tax: string;
  settlements: { id: string; restaurant_name?: string; status: string; net_payout: string; gross_sales?: string }[];
  payouts: { id: string; status: string; amount: string; partner_name?: string }[];
  refunds: { id: string; status: string; amount: string; reason?: string }[];
  reconciliation?: { delivered_orders: number; paid_payments: number; pending_refunds: number };
};

const TABS = ["overview", "customers", "restaurants", "partners", "orders", "finance", "marketing", "config", "reports", "support"] as const;

export default function AdminDashboard() {
  const user = useAuth((s) => s.user);
  const isAdmin = Boolean(user?.roles.includes("admin"));
  const [tab, setTab] = useState<(typeof TABS)[number]>("overview");
  const [customerQ, setCustomerQ] = useState("");
  const [orderQ, setOrderQ] = useState("");
  const [orderStatus, setOrderStatus] = useState("");
  const [editName, setEditName] = useState<Record<string, string>>({});
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null);
  const [commission, setCommission] = useState<Record<string, string>>({});
  const [coupon, setCoupon] = useState({ code: "FESTIVE10", discount_type: "percent", discount_value: "10", min_order_value: "199" });
  const [banner, setBanner] = useState({ title: "", image_url: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1200", link_url: "/restaurants" });
  const [referral, setReferral] = useState("Festive referral");
  const [city, setCity] = useState({ name: "", state: "Gujarat", center_lat: "23.0225", center_lng: "72.5714", radius_km: "8" });
  const [reply, setReply] = useState<Record<string, string>>({});
  const [settingDraft, setSettingDraft] = useState<Record<string, string>>({});

  const overview = useQuery({ queryKey: ["aov"], queryFn: () => api<Record<string, unknown>>("/admin/overview") });
  const customers = useQuery({ queryKey: ["acust", customerQ], queryFn: () => api<Customer[]>(`/admin/customers${customerQ ? `?q=${encodeURIComponent(customerQ)}` : ""}`) });
  const customerOrders = useQuery({
    queryKey: ["acust-orders", selectedCustomer],
    queryFn: () => api<Order[]>(`/admin/customers/${selectedCustomer}/orders`),
    enabled: Boolean(selectedCustomer),
  });
  const restaurants = useQuery({ queryKey: ["arest"], queryFn: () => api<Restaurant[]>("/admin/restaurants") });
  const partners = useQuery({ queryKey: ["apart"], queryFn: () => api<Partner[]>("/admin/partners") });
  const orders = useQuery({
    queryKey: ["aord", orderQ, orderStatus],
    queryFn: () => {
      const sp = new URLSearchParams();
      if (orderQ) sp.set("q", orderQ);
      if (orderStatus) sp.set("status", orderStatus);
      return api<Order[]>(`/admin/orders?${sp.toString()}`);
    },
  });
  const finance = useQuery({ queryKey: ["afin"], queryFn: () => api<Finance>("/admin/finance"), enabled: isAdmin });
  const tickets = useQuery({ queryKey: ["atik"], queryFn: () => api<Ticket[]>("/admin/tickets") });
  const coupons = useQuery({ queryKey: ["acoupons"], queryFn: () => api<{ id: string; code: string; discount_type: string; discount_value: string; is_active: boolean }[]>("/admin/coupons"), enabled: isAdmin });
  const banners = useQuery({ queryKey: ["abanners"], queryFn: () => api<{ id: string; title: string; image_url: string }[]>("/admin/banners"), enabled: isAdmin });
  const cities = useQuery({ queryKey: ["acities"], queryFn: () => api<{ id: string; name: string; state: string }[]>("/admin/cities"), enabled: isAdmin });
  const referrals = useQuery({ queryKey: ["areferrals"], queryFn: () => api<{ id: string; name: string; reward_points: number }[]>("/admin/referrals"), enabled: isAdmin });
  const settings = useQuery({ queryKey: ["asettings"], queryFn: () => api<Record<string, string>>("/admin/settings"), enabled: isAdmin });
  const analytics = useQuery({ queryKey: ["aan"], queryFn: () => api<Record<string, unknown>>("/admin/analytics"), enabled: isAdmin });
  const food = useQuery({ queryKey: ["afood"], queryFn: () => api<{ id: string; name: string; is_featured: boolean; price: string }[]>("/admin/food"), enabled: isAdmin });

  const settingKeys = useMemo(
    () => ["delivery_fee", "platform_fee", "tax_percent", "commission_percent", "delivery_radius_km", "min_order_value", "cancellation_window_minutes", "cod_enabled", "payment_methods", "notification_email", "notification_push"],
    [],
  );

  if (!user) {
    return (
      <main className="p-8">
        <Link href="/login">Login as admin or support</Link>
      </main>
    );
  }

  return (
    <DashboardShell
      title={isAdmin ? "Admin dashboard" : "Support dashboard"}
      links={TABS.filter((t) => isAdmin || !["finance", "marketing", "config", "reports"].includes(t)).map((t) => ({ href: `#${t}`, label: t }))}
      onNavigate={(href) => setTab(href.replace("#", "") as (typeof TABS)[number])}
      activeHref={`#${tab}`}
    >

      {tab === "overview" ? (
        <section id="overview" className="grid gap-3 md:grid-cols-4">
          {overview.data &&
            Object.entries(overview.data).map(([k, v]) => (
              <Card key={k}>
                <CardHeader>
                  <CardTitle className="text-xs capitalize">{k.replaceAll("_", " ")}</CardTitle>
                </CardHeader>
                <CardContent>{String(v)}</CardContent>
              </Card>
            ))}
        </section>
      ) : null}

      {tab === "customers" ? (
        <Card id="customers">
          <CardHeader>
            <CardTitle>Customer management</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Search customers" value={customerQ} onChange={(e) => setCustomerQ(e.target.value)} />
            {customers.data?.map((c) => (
              <div key={c.id} className="space-y-2 rounded border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {c.full_name} · {c.email} · {c.phone}
                  </span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setSelectedCustomer(c.id)}>
                      Orders
                    </Button>
                    {isAdmin ? (
                      <Button size="sm" variant="outline" onClick={() => api(`/admin/customers/${c.id}`, { method: "PATCH", body: JSON.stringify({ is_suspended: !c.is_suspended }) }).then(() => customers.refetch())}>
                        {c.is_suspended ? "Unsuspend" : "Suspend"}
                      </Button>
                    ) : null}
                  </div>
                </div>
                {isAdmin ? (
                  <div className="flex gap-2">
                    <Input value={editName[c.id] ?? c.full_name} onChange={(e) => setEditName({ ...editName, [c.id]: e.target.value })} />
                    <Button size="sm" onClick={() => api(`/admin/customers/${c.id}`, { method: "PATCH", body: JSON.stringify({ full_name: editName[c.id] ?? c.full_name }) }).then(() => customers.refetch())}>
                      Save name
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
            {selectedCustomer ? (
              <div className="rounded bg-slate-50 p-3 text-sm">
                <p className="font-medium">Order history</p>
                {customerOrders.data?.map((o) => (
                  <p key={o.id}>
                    {o.order_number} · {o.status} · ₹{o.total_amount}
                  </p>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {tab === "restaurants" ? (
        <Card id="restaurants">
          <CardHeader>
            <CardTitle>Restaurant management</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {restaurants.data?.map((r) => (
              <RestaurantAdminRow key={r.id} restaurant={r} isAdmin={isAdmin} commission={commission[r.id] ?? r.commission_percent ?? "18"} onCommission={(v) => setCommission({ ...commission, [r.id]: v })} onChanged={() => restaurants.refetch()} />
            ))}
          </CardContent>
        </Card>
      ) : null}

      {tab === "partners" ? (
        <Card id="partners">
          <CardHeader>
            <CardTitle>Delivery partner management</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {partners.data?.map((p) => (
              <PartnerAdminRow key={p.id} partner={p} isAdmin={isAdmin} onChanged={() => partners.refetch()} />
            ))}
          </CardContent>
        </Card>
      ) : null}

      {tab === "orders" ? (
        <Card id="orders">
          <CardHeader>
            <CardTitle>Order management</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Input placeholder="Search order number" value={orderQ} onChange={(e) => setOrderQ(e.target.value)} />
              <select className="rounded-md border px-3 py-2 text-sm" value={orderStatus} onChange={(e) => setOrderStatus(e.target.value)}>
                <option value="">All statuses</option>
                {["placed", "payment_confirmed", "restaurant_notified", "accepted", "preparing", "ready_for_pickup", "partner_assigned", "out_for_delivery", "delivered", "cancelled", "rejected"].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            {orders.data?.map((o) => (
              <OrderAdminRow key={o.id} order={o} isAdmin={isAdmin} onChanged={() => orders.refetch()} />
            ))}
          </CardContent>
        </Card>
      ) : null}

      {tab === "finance" && isAdmin ? (
        <Card id="finance">
          <CardHeader>
            <CardTitle>Finance management</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 md:grid-cols-3">
              <p>Platform revenue: ₹{finance.data?.platform_revenue}</p>
              <p>GMV: ₹{finance.data?.gmv}</p>
              <p>Restaurant commissions: ₹{finance.data?.restaurant_commissions}</p>
              <p>Delivery charges: ₹{finance.data?.delivery_charges}</p>
              <p>Platform fees: ₹{finance.data?.platform_fees}</p>
              <p>Tax: ₹{finance.data?.tax}</p>
              <p>
                Reconciliation: {finance.data?.reconciliation?.delivered_orders} delivered · {finance.data?.reconciliation?.paid_payments} paid · {finance.data?.reconciliation?.pending_refunds} pending refunds
              </p>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => api("/admin/settlements/run", { method: "POST" }).then(() => finance.refetch())}>Run restaurant settlements</Button>
              <Button variant="outline" onClick={() => api("/admin/payouts/run", { method: "POST" }).then(() => finance.refetch())}>
                Run partner payouts
              </Button>
            </div>
            <h3 className="font-medium">Restaurant settlements</h3>
            {finance.data?.settlements.length
              ? finance.data.settlements.map((s) => (
                  <p key={s.id}>
                    {s.restaurant_name} · {s.status} · net ₹{s.net_payout}
                  </p>
                ))
              : <p>No restaurant settlements yet.</p>}
            <h3 className="font-medium">Partner payouts</h3>
            {finance.data?.payouts.length
              ? finance.data.payouts.map((p) => (
                  <p key={p.id}>
                    {p.partner_name ? `${p.partner_name} · ` : ""}
                    {p.status} · ₹{p.amount}
                  </p>
                ))
              : <p>No partner payouts yet.</p>}
            <h3 className="font-medium">Refunds</h3>
            {finance.data?.refunds.length
              ? finance.data.refunds.map((r) => (
                  <p key={r.id}>
                    {r.status} · ₹{r.amount} · {r.reason}
                  </p>
                ))
              : <p>No refunds yet.</p>}
          </CardContent>
        </Card>
      ) : null}

      {tab === "marketing" && isAdmin ? (
        <Card id="marketing">
          <CardHeader>
            <CardTitle>Marketing management</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 md:grid-cols-4">
              <Input value={coupon.code} onChange={(e) => setCoupon({ ...coupon, code: e.target.value })} />
              <Input value={coupon.discount_value} onChange={(e) => setCoupon({ ...coupon, discount_value: e.target.value })} />
              <Input value={coupon.min_order_value} onChange={(e) => setCoupon({ ...coupon, min_order_value: e.target.value })} />
              <Button
                onClick={() =>
                  api("/admin/coupons", { method: "POST", body: JSON.stringify({ ...coupon, discount_value: Number(coupon.discount_value), min_order_value: Number(coupon.min_order_value) }) }).then(() => {
                    toast.success("Coupon created");
                    coupons.refetch();
                  })
                }
              >
                Create coupon
              </Button>
            </div>
            {coupons.data?.map((c) => (
              <p key={c.id} className="text-sm">
                {c.code} · {c.discount_type} {c.discount_value} · {c.is_active ? "active" : "inactive"}
              </p>
            ))}
            <div className="grid gap-2 md:grid-cols-3">
              <Input placeholder="Banner title" value={banner.title} onChange={(e) => setBanner({ ...banner, title: e.target.value })} />
              <Input placeholder="Image URL" value={banner.image_url} onChange={(e) => setBanner({ ...banner, image_url: e.target.value })} />
              <Button onClick={() => api("/admin/banners", { method: "POST", body: JSON.stringify(banner) }).then(() => banners.refetch())}>Add banner</Button>
            </div>
            {banners.data?.map((b) => (
              <p key={b.id} className="text-sm">
                {b.title}
              </p>
            ))}
            <h3 className="font-medium">Featured restaurants</h3>
            {restaurants.data?.map((r) => (
              <div key={r.id} className="flex justify-between text-sm">
                <span>
                  {r.name} {r.is_featured ? "· featured" : ""}
                </span>
                <Button size="sm" variant="outline" onClick={() => api(`/admin/restaurants/${r.id}/feature?featured=${!r.is_featured}`, { method: "POST" }).then(() => restaurants.refetch())}>
                  Toggle featured
                </Button>
              </div>
            ))}
            <h3 className="font-medium">Featured food items</h3>
            {food.data?.slice(0, 12).map((item) => (
              <div key={item.id} className="flex justify-between text-sm">
                <span>
                  {item.name} · ₹{item.price}
                </span>
                <Button size="sm" variant="outline" onClick={() => api(`/admin/food/${item.id}/feature?featured=${!item.is_featured}`, { method: "POST" }).then(() => food.refetch())}>
                  {item.is_featured ? "Unfeature" : "Feature"}
                </Button>
              </div>
            ))}
            <div className="flex gap-2">
              <Input value={referral} onChange={(e) => setReferral(e.target.value)} />
              <Button onClick={() => api(`/admin/referrals?name=${encodeURIComponent(referral)}&reward_points=50`, { method: "POST" }).then(() => referrals.refetch())}>Create referral campaign</Button>
            </div>
            {referrals.data?.map((r) => (
              <p key={r.id} className="text-sm">
                {r.name} · {r.reward_points} points
              </p>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {tab === "config" && isAdmin ? (
        <Card id="config">
          <CardHeader>
            <CardTitle>Platform configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {settingKeys.map((key) => (
              <div key={key} className="flex gap-2">
                <Input readOnly value={key} />
                <Input value={settingDraft[key] ?? settings.data?.[key] ?? ""} onChange={(e) => setSettingDraft({ ...settingDraft, [key]: e.target.value })} />
                <Button
                  onClick={() =>
                    api("/admin/settings", { method: "POST", body: JSON.stringify({ key, value: settingDraft[key] ?? settings.data?.[key] ?? "" }) }).then(() => {
                      toast.success("Saved");
                      settings.refetch();
                    })
                  }
                >
                  Save
                </Button>
              </div>
            ))}
            <h3 className="font-medium">Cities and service areas</h3>
            {cities.data?.map((c) => (
              <p key={c.id} className="text-sm">
                {c.name}, {c.state}
              </p>
            ))}
            <div className="grid gap-2 md:grid-cols-3">
              <Input placeholder="City" value={city.name} onChange={(e) => setCity({ ...city, name: e.target.value })} />
              <Input placeholder="State" value={city.state} onChange={(e) => setCity({ ...city, state: e.target.value })} />
              <Button
                onClick={() =>
                  api("/admin/cities", {
                    method: "POST",
                    body: JSON.stringify({ ...city, center_lat: Number(city.center_lat), center_lng: Number(city.center_lng), radius_km: Number(city.radius_km) }),
                  }).then(() => cities.refetch())
                }
              >
                Add city
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {tab === "reports" && isAdmin ? (
        <Card id="reports">
          <CardHeader>
            <CardTitle>Reports and analytics</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {analytics.data
              ? Object.entries(analytics.data)
                  .filter(([, v]) => typeof v !== "object")
                  .map(([k, v]) => (
                    <p key={k}>
                      {k.replaceAll("_", " ")}: {String(v)}
                    </p>
                  ))
              : null}
            <div className="space-y-2">
              {["revenue", "orders", "customers", "restaurants", "delivery", "payments", "refunds"].map((kind) => (
                <div key={kind} className="flex flex-wrap items-center gap-2">
                  <span className="w-28 capitalize">{kind}</span>
                  <Button size="sm" variant="outline" onClick={() => downloadFile(`/admin/reports/${kind}.csv`, `${kind}.csv`)}>
                    CSV
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => downloadFile(`/admin/reports/${kind}.pdf`, `${kind}.pdf`)}>
                    PDF
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {tab === "support" ? (
        <Card id="support">
          <CardHeader>
            <CardTitle>Customer complaints</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {tickets.data?.map((t) => (
              <div key={t.id} className="space-y-2 rounded border p-3 text-sm">
                <p className="font-medium">
                  {t.subject} · {t.status}
                </p>
                {t.messages?.map((m, i) => (
                  <p key={i}>{m.body}</p>
                ))}
                <div className="flex gap-2">
                  <Input value={reply[t.id] || ""} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} placeholder="Reply" />
                  <Button size="sm" onClick={() => api(`/admin/tickets/${t.id}/reply?body=${encodeURIComponent(reply[t.id] || "")}`, { method: "POST" }).then(() => tickets.refetch())}>
                    Send
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </DashboardShell>
  );
}

function RestaurantAdminRow({
  restaurant,
  isAdmin,
  commission,
  onCommission,
  onChanged,
}: {
  restaurant: Restaurant;
  isAdmin: boolean;
  commission: string;
  onCommission: (v: string) => void;
  onChanged: () => void;
}) {
  const docs = useQuery({ queryKey: ["rdocs", restaurant.id], queryFn: () => api<{ id: string; doc_type: string; status: string; file_url: string }[]>(`/admin/restaurants/${restaurant.id}/documents`) });
  return (
    <div className="space-y-2 rounded border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {restaurant.name} · {restaurant.verification_status} · {restaurant.avg_rating} ★
        </span>
        {isAdmin ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => api(`/admin/restaurants/${restaurant.id}/approve`, { method: "POST" }).then(onChanged)}>
              Approve
            </Button>
            <Button size="sm" variant="outline" onClick={() => api(`/admin/restaurants/${restaurant.id}/reject`, { method: "POST" }).then(onChanged)}>
              Reject
            </Button>
            <Button size="sm" variant="outline" onClick={() => api(`/admin/restaurants/${restaurant.id}/suspend`, { method: "POST" }).then(onChanged)}>
              Suspend
            </Button>
          </div>
        ) : null}
      </div>
      {isAdmin ? (
        <div className="flex gap-2">
          <Input className="w-28" value={commission} onChange={(e) => onCommission(e.target.value)} />
          <Button size="sm" variant="outline" onClick={() => api("/admin/restaurants/commission", { method: "POST", body: JSON.stringify({ restaurant_id: restaurant.id, commission_percent: Number(commission) }) }).then(onChanged)}>
            Set commission
          </Button>
        </div>
      ) : null}
      {docs.data?.length ? (
        docs.data.map((d) => (
          <div key={d.id} className="flex justify-between">
            <a className="underline" href={d.file_url}>
              {d.doc_type} · {d.status}
            </a>
            {isAdmin ? (
              <Button size="sm" variant="outline" onClick={() => api(`/admin/restaurants/documents/${d.id}/verify?approved=true`, { method: "POST" }).then(() => docs.refetch())}>
                Verify
              </Button>
            ) : null}
          </div>
        ))
      ) : (
        <p className="text-muted-foreground">No documents uploaded yet.</p>
      )}
    </div>
  );
}

function PartnerAdminRow({ partner, isAdmin, onChanged }: { partner: Partner; isAdmin: boolean; onChanged: () => void }) {
  const docs = useQuery({ queryKey: ["pdocs", partner.id], queryFn: () => api<{ id: string; doc_type: string; status: string }[]>(`/admin/partners/${partner.id}/documents`) });
  return (
    <div className="space-y-2 rounded border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {partner.full_name} · {partner.approval_status} · {partner.is_online ? "online" : "offline"} · {partner.vehicle_number}
        </span>
        {isAdmin ? (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => api(`/admin/partners/${partner.id}/approve`, { method: "POST" }).then(onChanged)}>
              Approve
            </Button>
            <Button size="sm" variant="outline" onClick={() => api(`/admin/partners/${partner.id}/suspend`, { method: "POST" }).then(onChanged)}>
              Suspend
            </Button>
          </div>
        ) : null}
      </div>
      {docs.data?.map((d) => (
        <p key={d.id}>
          {d.doc_type} · {d.status}
        </p>
      ))}
    </div>
  );
}

const CANCELLABLE = new Set(["placed", "payment_confirmed", "restaurant_notified", "accepted", "preparing", "ready_for_pickup", "partner_assigned", "partner_at_restaurant"]);

function paymentLabel(method: string, status: string) {
  return `${method.replaceAll("_", " ").toUpperCase()} · ${status.replaceAll("_", " ")}`;
}

function OrderAdminRow({ order, isAdmin, onChanged }: { order: Order; isAdmin: boolean; onChanged: () => void }) {
  const payments = useQuery({ queryKey: ["opay", order.id], queryFn: () => api<{ status: string; method: string; amount: string; provider: string }[]>(`/admin/orders/${order.id}/payments`) });
  const canCancel = CANCELLABLE.has(order.status);
  const canRefund = isAdmin && order.payment_status === "paid";
  return (
    <div className="space-y-1 rounded border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {order.order_number} · {order.restaurant_name} · {order.status} · {order.payment_status} · ₹{order.total_amount}
        </span>
        <div className="flex gap-2">
          {canCancel ? (
            <Button size="sm" variant="outline" onClick={() => api(`/admin/orders/${order.id}/cancel?reason=Admin`, { method: "POST" }).then(onChanged).catch((e) => toast.error(e.message))}>
              Cancel
            </Button>
          ) : null}
          {canRefund ? (
            <Button size="sm" variant="outline" onClick={() => api(`/admin/orders/${order.id}/refund?reason=Admin`, { method: "POST" }).then(() => toast.success("Refund recorded")).catch((e) => toast.error(e.message))}>
              Refund
            </Button>
          ) : null}
        </div>
      </div>
      {payments.data?.map((p, i) => (
        <p key={i}>
          Payment {paymentLabel(p.method, p.status)} · ₹{p.amount}
        </p>
      ))}
      <p className="text-xs text-muted-foreground">
        Track delivery: {order.status.replaceAll("_", " ")}
        {order.address ? ` · ${order.address.line1}, ${order.address.city}` : ""}
        {order.delayed ? " · delayed" : ""}
      </p>
      {order.timeline?.length ? (
        <p className="text-xs text-muted-foreground">
          Timeline: {order.timeline.map((step) => step.to_status.replaceAll("_", " ")).join(" → ")}
        </p>
      ) : null}
    </div>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, API_URL } from "@/lib/api";
import { useAuth } from "@/lib/store";
import Link from "next/link";

type RequestRow = {
  assignment_id: string;
  status: string;
  earnings_amount: string;
  order: {
    id: string;
    order_number: string;
    restaurant_name?: string;
    restaurant_address?: string;
    customer_name?: string;
    customer_phone?: string;
    address?: { line1: string; lat?: string; lng?: string };
    restaurant_lat?: string;
    restaurant_lng?: string;
  };
};

export default function DeliveryDashboard() {
  const user = useAuth((s) => s.user);
  const me = useQuery({
    queryKey: ["dme"],
    queryFn: () => api<{ approval_status: string; address?: string; vehicle_type?: string; vehicle_number?: string; license_number?: string; current_lat?: string; current_lng?: string }>("/delivery/me"),
    retry: false,
  });
  const dash = useQuery({ queryKey: ["ddash"], queryFn: () => api<Record<string, unknown>>("/delivery/dashboard"), refetchInterval: 4000, enabled: Boolean(me.data) });
  const reqs = useQuery({ queryKey: ["dreq"], queryFn: () => api<RequestRow[]>("/delivery/requests"), refetchInterval: 4000, enabled: Boolean(me.data) });
  const earnings = useQuery({
    queryKey: ["dearn"],
    queryFn: () => api<{ deliveries: { earnings: string; incentive: string; tip: string; penalty: string; status: string }[]; payouts: { amount: string; status: string }[] }>("/delivery/earnings"),
    enabled: Boolean(me.data),
  });
  const docs = useQuery({ queryKey: ["ddocs"], queryFn: () => api<{ id: string; doc_type: string; status: string }[]>("/delivery/documents"), enabled: Boolean(me.data) });
  const config = useQuery({ queryKey: ["config"], queryFn: () => api<{ google_maps_api_key?: string | null; fallback_labels: { maps?: string | null } }>("/config/public") });
  const [reg, setReg] = useState({ address: "", vehicle_type: "bike", vehicle_number: "", license_number: "", bank_account_name: "", bank_account_number: "", bank_ifsc: "" });
  const [docType, setDocType] = useState("license");
  const [file, setFile] = useState<File | null>(null);
  const [proof, setProof] = useState<File | null>(null);

  async function act(path: string) {
    try {
      await api(path, { method: "POST" });
      reqs.refetch();
      dash.refetch();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function shareLocation() {
    const fallback = { lat: 23.036, lng: 72.561 };
    const send = async (lat: number, lng: number, local: boolean) => {
      await api("/delivery/location", { method: "POST", body: JSON.stringify({ lat, lng }) });
      toast.success(local ? `LOCAL/DEV location shared: ${lat}, ${lng}` : `Location shared: ${lat}, ${lng}`);
      me.refetch();
    };
    if (!navigator.geolocation) {
      await send(fallback.lat, fallback.lng, true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => send(pos.coords.latitude, pos.coords.longitude, false),
      () => send(fallback.lat, fallback.lng, true),
    );
  }

  async function upload(path: string, selected: File | null, extra = "") {
    if (!selected) return toast.error("Choose a file");
    const body = new FormData();
    body.append("file", selected);
    await api(`${path}${extra}`, { method: "POST", body });
    toast.success("Uploaded");
    docs.refetch();
  }

  if (!user) {
    return (
      <main className="p-8">
        <Link href="/login">Login as delivery partner</Link>
      </main>
    );
  }

  if (me.isError) {
    return (
      <DashboardShell title="Partner registration" links={[]}>
        <Card>
          <CardHeader>
            <CardTitle>Register as a delivery partner</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Input placeholder="Address" value={reg.address} onChange={(e) => setReg({ ...reg, address: e.target.value })} />
            <Input placeholder="Vehicle type" value={reg.vehicle_type} onChange={(e) => setReg({ ...reg, vehicle_type: e.target.value })} />
            <Input placeholder="Vehicle number" value={reg.vehicle_number} onChange={(e) => setReg({ ...reg, vehicle_number: e.target.value })} />
            <Input placeholder="Driving licence" value={reg.license_number} onChange={(e) => setReg({ ...reg, license_number: e.target.value })} />
            <Input placeholder="Bank account name" value={reg.bank_account_name} onChange={(e) => setReg({ ...reg, bank_account_name: e.target.value })} />
            <Input placeholder="Bank account number" value={reg.bank_account_number} onChange={(e) => setReg({ ...reg, bank_account_number: e.target.value })} />
            <Input placeholder="IFSC" value={reg.bank_ifsc} onChange={(e) => setReg({ ...reg, bank_ifsc: e.target.value })} />
            <Button onClick={() => api("/delivery/register", { method: "POST", body: JSON.stringify(reg) }).then(() => me.refetch())}>Submit for admin approval</Button>
          </CardContent>
        </Card>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      title="Delivery partner"
      links={[
        { href: "#dash", label: "Dashboard" },
        { href: "#workflow", label: "Deliveries" },
        { href: "#earnings", label: "Earnings" },
        { href: "#profile", label: "Profile" },
      ]}
    >
      <section id="dash" className="grid gap-3 md:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <span>{dash.data?.is_online ? "Online" : "Offline"}</span>
            <Button onClick={() => api(`/delivery/online?online=${!dash.data?.is_online}`, { method: "POST" }).then(() => dash.refetch()).catch((e) => toast.error(e.message))}>Toggle</Button>
          </CardContent>
        </Card>
        <Card><CardContent className="p-4">Requests {String(dash.data?.available_requests ?? 0)}</CardContent></Card>
        <Card><CardContent className="p-4">Active {String(dash.data?.active_deliveries ?? 0)}</CardContent></Card>
        <Card><CardContent className="p-4">Done {String(dash.data?.completed_deliveries ?? 0)}</CardContent></Card>
        <Card><CardContent className="p-4">Today ₹{String(dash.data?.daily_earnings ?? "0")}</CardContent></Card>
        <Card><CardContent className="p-4">Week ₹{String(dash.data?.weekly_earnings ?? "0")}</CardContent></Card>
        <Card><CardContent className="p-4">Month ₹{String(dash.data?.monthly_earnings ?? "0")}</CardContent></Card>
        <Card><CardContent className="p-4">Approval {String(dash.data?.approval_status ?? me.data?.approval_status)}</CardContent></Card>
      </section>

      <Card id="workflow">
        <CardHeader>
          <CardTitle>Delivery workflow</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button variant="outline" onClick={shareLocation}>
            Share live location
          </Button>
          {!reqs.data?.length ? <p className="text-sm text-muted-foreground">No delivery requests yet. New requests appear after a restaurant marks an order ready for pickup.</p> : null}
          {reqs.data?.map((r) => (
            <div key={r.assignment_id} className="space-y-2 rounded border p-3 text-sm">
              <p className="font-medium capitalize">
                {r.order.order_number} · {r.status.replaceAll("_", " ")} · ₹{r.earnings_amount}
              </p>
              <p>Restaurant: {r.order.restaurant_name}</p>
              <p>
                Customer: {r.order.customer_name} · {r.order.customer_phone ? <a className="underline" href={`tel:${r.order.customer_phone}`}>{r.order.customer_phone}</a> : null}
              </p>
              <p>{r.order.address?.line1}</p>
              <div className="rounded bg-slate-100 p-3">
                {config.data?.google_maps_api_key ? (
                  <div className="space-y-1">
                    <a className="underline" href={`https://www.google.com/maps/dir/?api=1&destination=${r.order.restaurant_lat},${r.order.restaurant_lng}`} target="_blank">
                      Navigate to restaurant
                    </a>
                    <br />
                    <a className="underline" href={`https://www.google.com/maps/dir/?api=1&destination=${r.order.address?.lat},${r.order.address?.lng}`} target="_blank">
                      Navigate to customer
                    </a>
                  </div>
                ) : (
                  <p>
                    LOCAL/DEV maps fallback — restaurant {r.order.restaurant_lat}, {r.order.restaurant_lng}; customer {r.order.address?.lat}, {r.order.address?.lng}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {r.status === "offered" ? (
                  <>
                    <Button size="sm" onClick={() => act(`/delivery/assignments/${r.assignment_id}/accept`)}>Accept</Button>
                    <Button size="sm" variant="outline" onClick={() => act(`/delivery/assignments/${r.assignment_id}/reject`)}>Reject</Button>
                  </>
                ) : null}
                {r.status === "accepted" ? (
                  <Button size="sm" variant="secondary" onClick={() => act(`/delivery/assignments/${r.assignment_id}/arrived`)}>Arrived</Button>
                ) : null}
                {r.status === "at_restaurant" ? (
                  <Button size="sm" onClick={() => act(`/delivery/assignments/${r.assignment_id}/pickup`)}>Picked up</Button>
                ) : null}
                {["picked_up", "out_for_delivery"].includes(r.status) ? (
                  <Button size="sm" onClick={() => act(`/delivery/assignments/${r.assignment_id}/deliver`)}>Delivered</Button>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Input type="file" onChange={(e) => setProof(e.target.files?.[0] || null)} />
                <Button size="sm" variant="outline" onClick={() => upload(`/delivery/assignments/${r.assignment_id}/proof`, proof)}>
                  Upload proof
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card id="earnings">
        <CardHeader>
          <CardTitle>Earnings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {earnings.data?.deliveries.map((d, i) => (
            <p key={i}>
              {d.status.replaceAll("_", " ")} · ₹{d.earnings} · incentive ₹{d.incentive} · tip ₹{d.tip} · penalty ₹{d.penalty}
            </p>
          ))}
          <h3 className="pt-2 font-medium">Settlements</h3>
          {earnings.data?.payouts.length ? earnings.data.payouts.map((p, i) => (
            <p key={i}>
              {p.status} · ₹{p.amount}
            </p>
          )) : <p>No settlements yet.</p>}
        </CardContent>
      </Card>

      <Card id="profile">
        <CardHeader>
          <CardTitle>Profile, documents and bank details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2">
          <p className="text-sm">
            {me.data?.vehicle_type} · {me.data?.vehicle_number} · licence {me.data?.license_number}
          </p>
          <Input placeholder="Address" defaultValue={me.data?.address} onChange={(e) => setReg({ ...reg, address: e.target.value })} />
          <Input placeholder="Vehicle type" defaultValue={me.data?.vehicle_type} onChange={(e) => setReg({ ...reg, vehicle_type: e.target.value })} />
          <Input placeholder="Vehicle number" defaultValue={me.data?.vehicle_number} onChange={(e) => setReg({ ...reg, vehicle_number: e.target.value })} />
          <Input placeholder="Licence" defaultValue={me.data?.license_number} onChange={(e) => setReg({ ...reg, license_number: e.target.value })} />
          <Button
            onClick={() =>
              api("/delivery/me", {
                method: "PATCH",
                body: JSON.stringify({
                  address: reg.address || me.data?.address || "",
                  vehicle_type: reg.vehicle_type || me.data?.vehicle_type || "bike",
                  vehicle_number: reg.vehicle_number || me.data?.vehicle_number,
                  license_number: reg.license_number || me.data?.license_number,
                }),
              }).then(() => toast.success("Profile saved"))
            }
          >
            Save profile
          </Button>
          <div className="flex gap-2">
            <Input value={docType} onChange={(e) => setDocType(e.target.value)} />
            <Input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <Button variant="outline" onClick={() => upload(`/delivery/documents?doc_type=${encodeURIComponent(docType)}`, file)}>
              Upload document
            </Button>
          </div>
          {docs.data?.map((d) => (
            <p key={d.id} className="text-sm">
              {d.doc_type} · {d.status}
            </p>
          ))}
          <p className="text-xs text-muted-foreground">Uploads are stored on the API at {API_URL}/uploads.</p>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, getToken } from "@/lib/api";

const LIFECYCLE = [
  "placed",
  "payment_confirmed",
  "restaurant_notified",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "partner_assigned",
  "partner_at_restaurant",
  "picked_up",
  "out_for_delivery",
  "delivered",
];

type Order = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  total_amount: string;
  restaurant_name?: string;
  restaurant_phone?: string;
  restaurant_address?: string;
  restaurant_lat?: string;
  restaurant_lng?: string;
  delayed?: boolean;
  estimated_delivery_at?: string | null;
  timeline: { to_status: string; note?: string | null; created_at?: string | null }[];
  partner?: { name?: string | null; phone?: string | null; lat?: string | null; lng?: string | null; vehicle_number?: string | null } | null;
  items: { name: string; quantity: number; unit_price: string }[];
  address?: { line1: string; city: string } | null;
};

export default function OrderTrackPage() {
  const { id } = useParams<{ id: string }>();
  const order = useQuery({ queryKey: ["order", id], queryFn: () => api<Order>(`/orders/${id}`), refetchInterval: 4000 });
  const config = useQuery({ queryKey: ["config"], queryFn: () => api<{ fallback_labels: { maps?: string | null }; google_maps_api_key?: string | null }>("/config/public") });
  const notes = useQuery({ queryKey: ["notes"], queryFn: () => api<{ id: string; title: string; body: string }[]>("/notifications"), refetchInterval: 5000 });
  const [live, setLive] = useState<{ lat?: string; lng?: string } | null>(null);

  useEffect(() => {
    const token = getToken();
    const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${wsProto}://${window.location.host}/ws/orders/${id}?token=${token || ""}`;
    const ws = new WebSocket(wsUrl);
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === "partner_location") setLive({ lat: data.lat, lng: data.lng });
      } catch {
        /* ignore */
      }
      order.refetch();
    };
    return () => ws.close();
  }, [id]);

  const o = order.data;
  const reached = useMemo(() => new Set((o?.timeline || []).map((t) => t.to_status)), [o]);
  const lat = live?.lat || o?.partner?.lat || o?.restaurant_lat;
  const lng = live?.lng || o?.partner?.lng || o?.restaurant_lng;
  const moving = Boolean(o?.partner?.lat && o?.partner?.lng);

  async function cancel() {
    await api(`/orders/${id}/cancel`, { method: "POST" });
    toast.success("Cancelled");
    order.refetch();
  }

  async function reorder() {
    await api(`/orders/${id}/reorder`, { method: "POST" });
    toast.success("Items added to cart");
  }

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold">Track {o?.order_number}</h1>
        {o?.delayed ? <p className="rounded bg-amber-50 p-2 text-sm">This order is delayed.</p> : null}
        <Card>
          <CardContent className="space-y-2 p-4">
            <p className="text-lg font-medium capitalize">{o?.status?.replaceAll("_", " ")}</p>
            <p>Payment: {o?.payment_status}</p>
            <p>ETA: {o?.estimated_delivery_at ? new Date(o.estimated_delivery_at).toLocaleTimeString() : "Updating"}</p>
            <p>Delivering to {o?.address?.line1}, {o?.address?.city}</p>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border p-3 text-sm">
                <p className="font-medium">Restaurant</p>
                <p>{o?.restaurant_name}</p>
                <p>{o?.restaurant_address}</p>
                {o?.restaurant_phone ? <a className="underline" href={`tel:${o.restaurant_phone}`}>{o.restaurant_phone}</a> : null}
              </div>
              <div className="rounded-lg border p-3 text-sm">
                <p className="font-medium">Delivery partner</p>
                {o?.partner ? (
                  <>
                    <p>{o.partner.name} · {o.partner.vehicle_number}</p>
                    {o.partner.phone ? <a className="underline" href={`tel:${o.partner.phone}`}>{o.partner.phone}</a> : null}
                  </>
                ) : (
                  <p>Partner will be assigned after the restaurant marks the order ready.</p>
                )}
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border bg-slate-100">
              {config.data?.google_maps_api_key && lat && lng ? (
                <iframe title="map" className="h-64 w-full" src={`https://maps.google.com/maps?q=${lat},${lng}&z=14&output=embed`} />
              ) : (
                <div className="space-y-2 p-4 text-sm">
                  <p className="font-medium">LOCAL/DEV maps fallback</p>
                  <p>Google Maps key is not configured.</p>
                  <p>Restaurant: {o?.restaurant_lat}, {o?.restaurant_lng}</p>
                  <p>Partner: {moving ? `${lat}, ${lng}` : "Waiting for the partner to share a live location"}</p>
                  <div className="relative h-40 rounded-lg bg-emerald-50">
                    <div className="absolute left-6 top-6 rounded bg-white px-2 py-1 text-xs">Restaurant</div>
                    <div className="absolute bottom-6 right-6 rounded bg-white px-2 py-1 text-xs">Customer</div>
                    {moving ? <div className="absolute left-1/2 top-1/2 -translate-x-1/2 rounded bg-orange-500 px-2 py-1 text-xs text-white">Partner {lat}, {lng}</div> : null}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-3 p-4">
            <h2 className="font-medium">Order timeline</h2>
            {LIFECYCLE.map((step) => {
              const event = o?.timeline.find((t) => t.to_status === step);
              const done = reached.has(step);
              return (
                <div key={step} className="flex gap-3 text-sm">
                  <span className={`mt-1 h-3 w-3 rounded-full ${done ? "bg-orange-500" : "bg-slate-300"}`} />
                  <div>
                    <p className={done ? "font-medium capitalize" : "capitalize text-muted-foreground"}>{step.replaceAll("_", " ")}</p>
                    {event?.note ? <p className="text-xs text-muted-foreground">{event.note}</p> : null}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 p-4 text-sm">
            {o?.items.map((item, i) => (
              <p key={i}>{item.quantity} × {item.name} · ₹{item.unit_price}</p>
            ))}
            <p className="font-medium">Total ₹{o?.total_amount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-1 p-4 text-sm">
            <h2 className="font-medium">Real-time notifications</h2>
            {notes.data?.filter((n) => !o?.order_number || n.body.includes(o.order_number)).slice(0, 6).map((n) => (
              <p key={n.id}>
                {n.title}: {n.body}
              </p>
            ))}
          </CardContent>
        </Card>
        <div className="flex gap-2">
          {o && !["delivered", "cancelled", "rejected", "picked_up", "out_for_delivery"].includes(o.status) ? (
            <Button variant="outline" onClick={cancel}>Cancel</Button>
          ) : null}
          <Button onClick={reorder}>Reorder</Button>
        </div>
      </main>
    </>
  );
}

"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { API_URL, api, getToken } from "@/lib/api";

type Order = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  total_amount: string;
  restaurant_name?: string;
  restaurant_phone?: string;
  delayed?: boolean;
  timeline: { to_status: string; note?: string | null; created_at?: string | null }[];
  partner?: { name?: string | null; phone?: string | null; lat?: string | null; lng?: string | null } | null;
  items: { name: string; quantity: number }[];
};

export default function OrderTrackPage() {
  const { id } = useParams<{ id: string }>();
  const order = useQuery({ queryKey: ["order", id], queryFn: () => api<Order>(`/orders/${id}`), refetchInterval: 5000 });
  const config = useQuery({ queryKey: ["config"], queryFn: () => api<{ fallback_labels: { maps?: string | null }; google_maps_api_key?: string | null }>("/config/public") });
  const [live, setLive] = useState<string>("");

  useEffect(() => {
    const token = getToken();
    const wsUrl = (process.env.NEXT_PUBLIC_WS_URL || API_URL.replace("http", "ws")) + `/ws/orders/${id}?token=${token || ""}`;
    const ws = new WebSocket(wsUrl);
    ws.onmessage = (ev) => {
      setLive(ev.data);
      order.refetch();
    };
    return () => ws.close();
  }, [id]);

  async function cancel() {
    await api(`/orders/${id}/cancel`, { method: "POST" });
    toast.success("Cancelled");
    order.refetch();
  }

  async function reorder() {
    await api(`/orders/${id}/reorder`, { method: "POST" });
    toast.success("Items added to cart");
  }

  const o = order.data;
  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold">Track {o?.order_number}</h1>
        {o?.delayed ? <p className="rounded bg-amber-50 p-2 text-sm">This order is delayed.</p> : null}
        <Card>
          <CardContent className="space-y-2 p-4">
            <p>Status: {o?.status?.replaceAll("_", " ")}</p>
            <p>Payment: {o?.payment_status}</p>
            <p>Restaurant: {o?.restaurant_name} · {o?.restaurant_phone}</p>
            {o?.partner ? <p>Partner: {o.partner.name} · {o.partner.phone}</p> : null}
            <div className="rounded-xl border bg-slate-100 p-6 text-sm">
              {config.data?.google_maps_api_key ? (
                <iframe
                  title="map"
                  className="h-56 w-full rounded"
                  src={`https://maps.google.com/maps?q=${o?.partner?.lat || 12.97},${o?.partner?.lng || 77.59}&z=14&output=embed`}
                />
              ) : (
                <div>
                  <p className="font-medium">LOCAL/DEV maps fallback</p>
                  <p>Google Maps key is not configured. Live coordinates: {o?.partner?.lat || "—"}, {o?.partner?.lng || "—"}</p>
                </div>
              )}
            </div>
            {live ? <p className="text-xs text-muted-foreground">Live event: {live}</p> : null}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4">
            <h2 className="font-medium">Timeline</h2>
            {o?.timeline.map((t, i) => (
              <div key={i} className="text-sm">
                {t.to_status} {t.note ? `— ${t.note}` : ""}
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button variant="outline" onClick={cancel}>
            Cancel
          </Button>
          <Button onClick={reorder}>Reorder</Button>
        </div>
      </main>
    </>
  );
}

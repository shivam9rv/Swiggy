"use client";

import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import Link from "next/link";

type RequestRow = {
  assignment_id: string;
  status: string;
  earnings_amount: string;
  order: {
    order_number: string;
    restaurant_name?: string;
    customer_name?: string;
    customer_phone?: string;
    address?: { line1: string };
    restaurant_lat?: string;
    restaurant_lng?: string;
  };
};

export default function DeliveryDashboard() {
  const dash = useQuery({ queryKey: ["ddash"], queryFn: () => api<Record<string, unknown>>("/delivery/dashboard"), refetchInterval: 4000 });
  const reqs = useQuery({ queryKey: ["dreq"], queryFn: () => api<RequestRow[]>("/delivery/requests"), refetchInterval: 4000 });
  const earnings = useQuery({ queryKey: ["dearn"], queryFn: () => api<{ deliveries: { earnings: string; tip: string; status: string }[] }>("/delivery/earnings") });
  const config = useQuery({ queryKey: ["config"], queryFn: () => api<{ google_maps_api_key?: string | null }>("/config/public") });

  async function act(path: string) {
    try {
      await api(path, { method: "POST" });
      reqs.refetch();
      dash.refetch();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <main className="mx-auto w-full max-w-lg space-y-4 px-4 py-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Delivery partner</h1>
        <Link href="/" className="text-sm underline">
          Home
        </Link>
      </div>
      <Card>
        <CardContent className="flex items-center justify-between p-4">
          <span>{dash.data?.is_online ? "Online" : "Offline"}</span>
          <Button onClick={() => api(`/delivery/online?online=${!dash.data?.is_online}`, { method: "POST" }).then(() => dash.refetch())}>
            Toggle
          </Button>
        </CardContent>
      </Card>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <Card><CardContent className="p-3">Today ₹{String(dash.data?.daily_earnings ?? "0")}</CardContent></Card>
        <Card><CardContent className="p-3">Week ₹{String(dash.data?.weekly_earnings ?? "0")}</CardContent></Card>
        <Card><CardContent className="p-3">Month ₹{String(dash.data?.monthly_earnings ?? "0")}</CardContent></Card>
        <Card><CardContent className="p-3">Done {String(dash.data?.completed_deliveries ?? 0)}</CardContent></Card>
      </div>
      {!reqs.data?.length ? (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">
            No delivery requests yet. New requests appear after a restaurant marks an order ready for pickup.
          </CardContent>
        </Card>
      ) : null}
      {reqs.data?.map((r) => (
        <Card key={r.assignment_id}>
          <CardHeader>
            <CardTitle className="text-base">{r.order.order_number}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>{r.status} · ₹{r.earnings_amount}</p>
            <p>Restaurant: {r.order.restaurant_name}</p>
            <p>Customer: {r.order.customer_name} · {r.order.customer_phone}</p>
            <p>{r.order.address?.line1}</p>
            <div className="rounded bg-slate-100 p-3">
              {config.data?.google_maps_api_key ? (
                <a className="underline" href={`https://www.google.com/maps/dir/?api=1&destination=${r.order.restaurant_lat},${r.order.restaurant_lng}`} target="_blank">
                  Navigate with Google Maps
                </a>
              ) : (
                <p>LOCAL/DEV maps fallback — restaurant {r.order.restaurant_lat}, {r.order.restaurant_lng}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => act(`/delivery/assignments/${r.assignment_id}/accept`)}>Accept</Button>
              <Button size="sm" variant="outline" onClick={() => act(`/delivery/assignments/${r.assignment_id}/reject`)}>Reject</Button>
              <Button size="sm" variant="secondary" onClick={() => act(`/delivery/assignments/${r.assignment_id}/arrived`)}>Arrived</Button>
              <Button size="sm" onClick={() => act(`/delivery/assignments/${r.assignment_id}/pickup`)}>Picked up</Button>
              <Button size="sm" onClick={() => act(`/delivery/assignments/${r.assignment_id}/deliver`)}>Delivered</Button>
            </div>
          </CardContent>
        </Card>
      ))}
      <Card>
        <CardHeader><CardTitle>Earnings</CardTitle></CardHeader>
        <CardContent className="text-sm">
          {earnings.data?.deliveries.map((d, i) => (
            <p key={i}>{d.status} · ₹{d.earnings} + tip ₹{d.tip}</p>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}

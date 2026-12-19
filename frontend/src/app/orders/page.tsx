"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CustomerHeader } from "@/components/customer-header";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";

export default function OrdersPage() {
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: () => api<{ id: string; order_number: string; status: string; total_amount: string; restaurant_name?: string }[]>("/orders"),
  });
  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl space-y-3 px-4 py-8">
        <h1 className="text-3xl font-semibold">Order history</h1>
        {orders.data?.map((o) => (
          <Link key={o.id} href={`/orders/${o.id}`}>
            <Card>
              <CardContent className="flex justify-between p-4">
                <div>
                  <div className="font-medium">{o.order_number}</div>
                  <div className="text-sm text-muted-foreground">{o.restaurant_name}</div>
                </div>
                <div className="text-right text-sm">
                  <div className="capitalize">{o.status.replaceAll("_", " ")}</div>
                  <div>₹{o.total_amount}</div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </main>
    </>
  );
}

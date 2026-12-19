"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CustomerHeader } from "@/components/customer-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export default function OrdersPage() {
  const router = useRouter();
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: () => api<{ id: string; order_number: string; status: string; total_amount: string; restaurant_name?: string }[]>("/orders"),
  });

  async function reorder(id: string) {
    await api(`/orders/${id}/reorder`, { method: "POST" });
    toast.success("Items added back to the cart");
    router.push("/cart");
  }
  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl space-y-3 px-4 py-8">
        <h1 className="text-3xl font-semibold">Order history</h1>
        {orders.data?.map((o) => (
          <Card key={o.id}>
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <Link href={`/orders/${o.id}`} className="flex-1">
                <div className="font-medium">{o.order_number}</div>
                <div className="text-sm text-muted-foreground">{o.restaurant_name}</div>
              </Link>
              <div className="text-right text-sm">
                <div className="capitalize">{o.status.replaceAll("_", " ")}</div>
                <div>₹{o.total_amount}</div>
                <Button size="sm" variant="outline" className="mt-2" onClick={() => reorder(o.id)}>
                  Reorder
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </main>
    </>
  );
}

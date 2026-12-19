"use client";

import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useState } from "react";

type Cart = {
  restaurant_name?: string | null;
  restriction_message: string;
  special_instructions?: string | null;
  pricing: {
    lines: { cart_item_id: string; name: string; quantity: number; line_total: string; special_instructions?: string | null; variant_name?: string | null; addons?: { name: string }[] }[];
    subtotal: string;
    tax_amount: string;
    delivery_fee: string;
    platform_fee: string;
    discount_amount: string;
    total_amount: string;
    coupon_code?: string | null;
  };
};

export default function CartPage() {
  const qc = useQueryClient();
  const cart = useQuery({ queryKey: ["cart"], queryFn: () => api<Cart>("/cart") });
  const [code, setCode] = useState("WELCOME50");
  const [note, setNote] = useState("");

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["cart"] });
  }

  async function qty(id: string, quantity: number) {
    await api(`/cart/items/${id}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
    await refresh();
  }

  async function apply() {
    try {
      await api("/cart/coupon", { method: "POST", body: JSON.stringify({ code }) });
      await refresh();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const p = cart.data?.pricing;
  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold">Cart</h1>
        <p className="rounded-lg bg-amber-50 p-3 text-sm">{cart.data?.restriction_message}</p>
        {cart.data?.restaurant_name ? <p>Ordering from {cart.data.restaurant_name}</p> : null}
        {p?.lines.map((line) => (
          <Card key={line.cart_item_id}>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <div className="font-medium">{line.name}</div>
                <div className="text-sm">₹{line.line_total}</div>
                {line.variant_name ? <div className="text-xs text-muted-foreground">{line.variant_name}</div> : null}
                {line.addons?.length ? <div className="text-xs text-muted-foreground">{line.addons.map((a) => a.name).join(", ")}</div> : null}
                {line.special_instructions ? <div className="text-xs text-muted-foreground">{line.special_instructions}</div> : null}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={() => qty(line.cart_item_id, line.quantity - 1)}>
                  -
                </Button>
                <span>{line.quantity}</span>
                <Button variant="outline" onClick={() => qty(line.cart_item_id, line.quantity + 1)}>
                  +
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        <div className="flex gap-2">
          <Input value={code} onChange={(e) => setCode(e.target.value)} />
          <Button onClick={apply}>Apply coupon</Button>
        </div>
        <div className="flex gap-2">
          <Input placeholder="Special instructions for the restaurant" value={note || cart.data?.special_instructions || ""} onChange={(e) => setNote(e.target.value)} />
          <Button variant="outline" onClick={() => api("/cart/instructions", { method: "POST", body: JSON.stringify({ special_instructions: note }) }).then(refresh)}>
            Save instructions
          </Button>
        </div>
        {p ? (
          <Card>
            <CardContent className="space-y-1 p-4 text-sm">
              <Row label="Subtotal" value={p.subtotal} />
              <Row label="Taxes" value={p.tax_amount} />
              <Row label="Delivery" value={p.delivery_fee} />
              <Row label="Platform fee" value={p.platform_fee} />
              <Row label="Discount" value={p.discount_amount} />
              <Row label="Total" value={p.total_amount} />
            </CardContent>
          </Card>
        ) : null}
        <Link href="/checkout">
          <Button className="w-full">Checkout</Button>
        </Link>
      </main>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span>₹{value}</span>
    </div>
  );
}

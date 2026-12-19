"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

type Address = { id: string; label: string; line1: string; city: string };
type Cart = { pricing: { total_amount: string; subtotal: string; tax_amount: string; delivery_fee: string; platform_fee: string; discount_amount: string } };

export default function CheckoutPage() {
  const router = useRouter();
  const addresses = useQuery({ queryKey: ["addresses"], queryFn: () => api<Address[]>("/addresses") });
  const cart = useQuery({ queryKey: ["cart"], queryFn: () => api<Cart>("/cart") });
  const config = useQuery({ queryKey: ["config"], queryFn: () => api<{ fallback_labels: { payments?: string | null }; integrations: { razorpay: boolean } }>("/config/public") });
  const [addressId, setAddressId] = useState("");
  const [method, setMethod] = useState("cod");
  const [instructions, setInstructions] = useState("");
  const [coupon, setCoupon] = useState("WELCOME50");
  const [newAddr, setNewAddr] = useState({ line1: "", city: "Ahmedabad", pincode: "380009", lat: "23.0225", lng: "72.5714" });

  async function addAddress() {
    const created = await api<Address>("/addresses", {
      method: "POST",
      body: JSON.stringify({ ...newAddr, label: "Other", lat: Number(newAddr.lat), lng: Number(newAddr.lng) }),
    });
    setAddressId(created.id);
    addresses.refetch();
  }

  async function place() {
    try {
      const selected = addressId || addresses.data?.[0]?.id;
      if (!selected) throw new Error("Add a delivery address");
      const result = await api<{
        order: { id: string };
        payment_id: string;
        payment: { provider: string; fallback?: boolean; label?: string };
      }>("/checkout", {
        method: "POST",
        body: JSON.stringify({ address_id: selected, payment_method: method, delivery_instructions: instructions }),
      });
      if (method === "cod") {
        toast.success("Order placed with cash on delivery");
        router.push(`/orders/${result.order.id}`);
        return;
      }
      if (result.payment.provider === "local_dev") {
        toast.message(result.payment.label || "LOCAL/DEV payment fallback");
        const verified = await api<{ order: { id: string } }>(`/payments/${result.payment_id}/local-complete`, { method: "POST" });
        toast.success("Payment verified on the server");
        router.push(`/orders/${verified.order.id}`);
        return;
      }
      toast.message("Complete Razorpay checkout, then the server will verify the signature.");
      router.push(`/orders/${result.order.id}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const p = cart.data?.pricing;
  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-3xl font-semibold">Checkout</h1>
        {config.data?.fallback_labels.payments ? <p className="rounded bg-amber-50 p-3 text-sm">{config.data.fallback_labels.payments}</p> : null}
        <Card>
          <CardContent className="space-y-2 p-4">
            <h2 className="font-medium">Delivery address</h2>
            {(addresses.data || []).map((a) => (
              <label key={a.id} className="flex gap-2 text-sm">
                <input type="radio" name="addr" checked={(addressId || addresses.data?.[0]?.id) === a.id} onChange={() => setAddressId(a.id)} />
                {a.label}: {a.line1}, {a.city}
              </label>
            ))}
            <div className="grid gap-2 md:grid-cols-2">
              <Input placeholder="New address" value={newAddr.line1} onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })} />
              <Button variant="outline" onClick={addAddress}>
                Save address
              </Button>
            </div>
            <Input placeholder="Delivery instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            <div className="flex gap-2">
              <Input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="Coupon" />
              <Button variant="outline" onClick={() => api("/cart/coupon", { method: "POST", body: JSON.stringify({ code: coupon }) }).then(() => cart.refetch()).catch((e) => toast.error(e.message))}>
                Apply coupon
              </Button>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4">
            <h2 className="font-medium">Payment method</h2>
            {["cod", "upi", "card", "netbanking", "razorpay"].map((m) => (
              <label key={m} className="flex gap-2 text-sm uppercase">
                <input type="radio" name="pay" checked={method === m} onChange={() => setMethod(m)} />
                {m}
              </label>
            ))}
          </CardContent>
        </Card>
        {p ? (
          <Card>
            <CardContent className="space-y-1 p-4 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span>₹{p.subtotal}</span></div>
              <div className="flex justify-between"><span>Taxes</span><span>₹{p.tax_amount}</span></div>
              <div className="flex justify-between"><span>Delivery</span><span>₹{p.delivery_fee}</span></div>
              <div className="flex justify-between"><span>Platform fee</span><span>₹{p.platform_fee}</span></div>
              <div className="flex justify-between"><span>Discount</span><span>₹{p.discount_amount}</span></div>
              <div className="flex justify-between font-semibold"><span>Payable</span><span>₹{p.total_amount}</span></div>
            </CardContent>
          </Card>
        ) : null}
        <Button className="w-full" onClick={place}>
          Place order
        </Button>
      </main>
    </>
  );
}

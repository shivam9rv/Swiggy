"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/store";

export default function RegisterPage() {
  const router = useRouter();
  const login = useAuth((s) => s.login);
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", password: "", role: "customer" });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const data = await api<{ access_token: string; user: { id: string; full_name: string; roles: string[] } }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(form),
      });
      login(data.access_token, data.user);
      router.push("/");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-md px-4 py-10">
        <Card>
          <CardHeader>
            <CardTitle>Create account</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={onSubmit}>
              <Label>Full name</Label>
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              <Label>Email</Label>
              <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <Label>Password</Label>
              <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <Label>Role</Label>
              <select className="w-full rounded-md border px-3 py-2" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="customer">Customer</option>
                <option value="restaurant">Restaurant owner</option>
                <option value="delivery_partner">Delivery partner</option>
              </select>
              <Button type="submit" className="w-full">
                Register
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </>
  );
}

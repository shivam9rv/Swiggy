"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/store";

const registerSchema = z.object({
  full_name: z.string().min(2, "Enter your name"),
  email: z.string().email("Enter a valid email"),
  phone: z.string().min(10, "Enter a mobile number"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(["customer", "restaurant", "delivery_partner"]),
});

type RegisterValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const login = useAuth((s) => s.login);
  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { full_name: "", email: "", phone: "", password: "", role: "customer" },
  });

  async function onSubmit(values: RegisterValues) {
    try {
      const data = await api<{ access_token: string; user: { id: string; full_name: string; roles: string[] } }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(values),
      });
      login(data.access_token, data.user);
      router.push(values.role === "restaurant" ? "/restaurant" : values.role === "delivery_partner" ? "/delivery" : "/");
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
            <form className="space-y-3" onSubmit={form.handleSubmit(onSubmit)}>
              <Label>Full name</Label>
              <Input {...form.register("full_name")} />
              {form.formState.errors.full_name ? <p className="text-sm text-red-600">{form.formState.errors.full_name.message}</p> : null}
              <Label>Email</Label>
              <Input {...form.register("email")} />
              {form.formState.errors.email ? <p className="text-sm text-red-600">{form.formState.errors.email.message}</p> : null}
              <Label>Phone</Label>
              <Input {...form.register("phone")} />
              {form.formState.errors.phone ? <p className="text-sm text-red-600">{form.formState.errors.phone.message}</p> : null}
              <Label>Password</Label>
              <Input type="password" {...form.register("password")} />
              {form.formState.errors.password ? <p className="text-sm text-red-600">{form.formState.errors.password.message}</p> : null}
              <Label>Role</Label>
              <select className="w-full rounded-md border px-3 py-2" {...form.register("role")}>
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

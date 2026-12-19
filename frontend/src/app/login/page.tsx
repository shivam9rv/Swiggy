"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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

type TokenResponse = { access_token: string; user: { id: string; full_name: string; roles: string[]; email?: string } };

const loginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const login = useAuth((s) => s.login);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "customer@example.com", password: "DemoPass123!" },
  });
  const [phone, setPhone] = useState("9000000003");
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  async function onEmail(values: LoginValues) {
    try {
      const data = await api<TokenResponse>("/auth/login", { method: "POST", body: JSON.stringify(values) });
      login(data.access_token, data.user);
      toast.success("Logged in");
      routeByRole(data.user.roles, router);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function requestOtp() {
    try {
      const data = await api<{ dev_otp?: string; label?: string }>("/auth/otp/request", { method: "POST", body: JSON.stringify({ phone }) });
      if (data.dev_otp) {
        setDevOtp(data.dev_otp);
        toast.message(data.label || "LOCAL/DEV OTP fallback");
      } else toast.success("OTP sent");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function verifyOtp() {
    try {
      const data = await api<TokenResponse>("/auth/otp/verify", { method: "POST", body: JSON.stringify({ phone, code: otp }) });
      login(data.access_token, data.user);
      routeByRole(data.user.roles, router);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function google() {
    try {
      const data = await api<TokenResponse & { label?: string }>("/auth/google", {
        method: "POST",
        body: JSON.stringify({ email: "google.customer@example.com", full_name: "Google Customer" }),
      });
      login(data.access_token, data.user);
      if (data.label) toast.message(data.label);
      router.push("/");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto grid w-full max-w-4xl gap-6 px-4 py-10 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Email login</CardTitle>
          </CardHeader>
          <CardContent>
            {ready ? (
            <form className="space-y-3" onSubmit={form.handleSubmit(onEmail)}>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" {...form.register("email")} />
                {form.formState.errors.email ? <p className="text-sm text-red-600">{form.formState.errors.email.message}</p> : null}
              </div>
              <div>
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" {...form.register("password")} />
                {form.formState.errors.password ? <p className="text-sm text-red-600">{form.formState.errors.password.message}</p> : null}
              </div>
              <Button type="submit" className="w-full">
                Login
              </Button>
            </form>
            ) : (
              <p className="text-sm text-muted-foreground">Loading login form…</p>
            )}
            <div className="mt-4 flex justify-between text-sm">
              <Link href="/register">Create account</Link>
              <Link href="/forgot-password">Forgot password</Link>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Mobile OTP / Google</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label>Mobile number</Label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Button variant="outline" className="w-full" onClick={requestOtp}>
              Send OTP
            </Button>
            {devOtp ? <p className="rounded bg-amber-50 p-2 text-sm">LOCAL/DEV OTP: {devOtp}</p> : null}
            <Input placeholder="OTP" value={otp} onChange={(e) => setOtp(e.target.value)} />
            <Button className="w-full" onClick={verifyOtp}>
              Verify OTP
            </Button>
            <Button variant="secondary" className="w-full" onClick={google}>
              Continue with Google
            </Button>
          </CardContent>
        </Card>
      </main>
    </>
  );
}

function routeByRole(roles: string[], router: ReturnType<typeof useRouter>) {
  if (roles.includes("admin") || roles.includes("support")) router.push("/admin");
  else if (roles.includes("restaurant")) router.push("/restaurant");
  else if (roles.includes("delivery_partner")) router.push("/delivery");
  else router.push("/");
}

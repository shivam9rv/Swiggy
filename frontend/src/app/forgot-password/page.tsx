"use client";

import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [devToken, setDevToken] = useState<string | null>(null);

  async function request(e: FormEvent) {
    e.preventDefault();
    const data = await api<{ dev_reset_token?: string; label?: string }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    if (data.dev_reset_token) {
      setDevToken(data.dev_reset_token);
      toast.message(data.label || "LOCAL/DEV SMTP fallback");
    } else toast.success("If the account exists, a reset email was sent");
  }

  async function reset(e: FormEvent) {
    e.preventDefault();
    await api("/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
    toast.success("Password updated");
  }

  return (
    <>
      <CustomerHeader />
      <main className="mx-auto w-full max-w-md space-y-4 px-4 py-10">
        <Card>
          <CardHeader>
            <CardTitle>Forgot password</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={request}>
              <Input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button type="submit">Send reset link</Button>
            </form>
            {devToken ? <p className="mt-3 rounded bg-amber-50 p-2 text-sm">LOCAL/DEV reset token: {devToken}</p> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Reset password</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={reset}>
              <Input placeholder="Token" value={token} onChange={(e) => setToken(e.target.value)} />
              <Input type="password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button type="submit">Reset</Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </>
  );
}

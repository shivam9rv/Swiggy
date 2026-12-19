"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ShoppingBag, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth, useLocationStore } from "@/lib/store";

export function CustomerHeader() {
  const user = useAuth((s) => s.user);
  const hydrated = useAuth((s) => s.hydrated);
  const hydrate = useAuth((s) => s.hydrate);
  const logout = useAuth((s) => s.logout);
  const cityName = useLocationStore((s) => s.cityName);
  useEffect(() => {
    hydrate();
  }, [hydrate]);
  return (
    <header className="sticky top-0 z-40 border-b bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="text-xl font-semibold tracking-tight text-orange-600">
          PlateRoute
        </Link>
        <div className="hidden text-sm text-muted-foreground md:block">Delivering to {cityName}</div>
        <nav className="flex items-center gap-2">
          <Link href="/restaurants">
            <Button variant="ghost">Restaurants</Button>
          </Link>
          <Link href="/cart">
            <Button variant="ghost" size="icon" aria-label="Cart">
              <ShoppingBag />
            </Button>
          </Link>
          {!hydrated ? null : user ? (
            <>
              <Link href="/profile">
                <Button variant="ghost" size="icon" aria-label="Profile">
                  <User />
                </Button>
              </Link>
              <Button variant="outline" onClick={logout}>
                Logout
              </Button>
            </>
          ) : (
            <Link href="/login">
              <Button>Login</Button>
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

"use client";

import Link from "next/link";
import { useAuth } from "@/lib/store";
import { Button } from "@/components/ui/button";

export function DashboardShell({
  title,
  links,
  children,
  onNavigate,
}: {
  title: string;
  links: { href: string; label: string }[];
  children: React.ReactNode;
  onNavigate?: (href: string) => void;
}) {
  const logout = useAuth((s) => s.logout);
  return (
    <div className="min-h-screen bg-orange-50/40">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <Link href="/" className="text-sm text-orange-600">
              PlateRoute
            </Link>
            <h1 className="text-xl font-semibold">{title}</h1>
          </div>
          <nav className="flex flex-wrap gap-2">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-full border bg-white px-3 py-1 text-sm"
                onClick={(e) => {
                  if (onNavigate) {
                    e.preventDefault();
                    onNavigate(link.href);
                  }
                }}
              >
                {link.label}
              </a>
            ))}
            <Button variant="outline" size="sm" onClick={logout}>
              Logout
            </Button>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}

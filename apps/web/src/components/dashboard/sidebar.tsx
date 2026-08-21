"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/dashboard/applications", label: "Dossiers" },
  { href: "/dashboard/pricing", label: "Pricing grid" },
  { href: "/dashboard/settings", label: "Settings" },
];

export function Sidebar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r bg-zinc-50 dark:bg-zinc-950">
      <div className="flex h-14 items-center border-b px-4">
        <span className="text-base font-semibold tracking-tight">Assuvo</span>
      </div>
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              pathname === item.href && "bg-muted text-foreground",
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="border-t p-3">
        <div className="mb-2 px-1 text-xs text-muted-foreground">
          {user?.firstName || user?.lastName ? (
            <span className="truncate">{`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim()}</span>
          ) : (
            <span className="truncate">{user?.email}</span>
          )}
        </div>
        <Button variant="outline" size="sm" className="w-full" onClick={() => void logout()}>
          Sign out
        </Button>
      </div>
    </aside>
  );
}

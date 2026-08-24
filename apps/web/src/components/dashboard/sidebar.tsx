"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Calculator,
  FolderOpen,
  Gauge,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";

const navSections = [
  {
    label: "Pilotage",
    items: [
      { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
      { href: "/dashboard/applications", label: "Dossiers", icon: FolderOpen },
      { href: "/dashboard/analytics", label: "Performance", icon: Gauge },
    ],
  },
  {
    label: "Configuration",
    items: [
      { href: "/dashboard/pricing", label: "Grille tarifaire", icon: Calculator },
      { href: "/dashboard/assistants", label: "Assistant IA", icon: Bot },
      { href: "/dashboard/integrations", label: "Intégrations", icon: Webhook },
      { href: "/dashboard/settings", label: "Paramètres", icon: Settings },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  COURTIER: "Courtier",
  SUPER_ADMIN: "Administrateur",
};

function initials(user: { firstName?: string | null; lastName?: string | null; email?: string | null }) {
  const a = user.firstName?.[0];
  const b = user.lastName?.[0];
  if (a || b) return `${a ?? ""}${b ?? ""}`.toUpperCase();
  return user.email?.slice(0, 2).toUpperCase() ?? "??";
}

export function Sidebar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();

  if (!user) return null;

  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email;

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-indigo-400 text-primary-foreground shadow-sm">
          <ShieldCheck className="size-4.5" strokeWidth={2.2} />
        </span>
        <div className="leading-tight">
          <p className="text-[15px] font-semibold tracking-tight">Assuvo</p>
          <p className="text-[11px] text-muted-foreground">CRM assurance IA</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
        {navSections.map((section) => (
          <div key={section.label}>
            <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80">
              {section.label}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active =
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "absolute left-0 h-4.5 w-0.5 -translate-x-1.5 rounded-full bg-primary transition-opacity",
                          active ? "opacity-100" : "opacity-0",
                        )}
                      />
                      <item.icon
                        className={cn(
                          "size-4 transition-colors",
                          active ? "text-primary" : "text-muted-foreground/70 group-hover:text-muted-foreground",
                        )}
                        strokeWidth={2}
                      />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
            {initials(user)}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium">{displayName}</p>
            <p className="truncate text-[11px] text-muted-foreground">
              {ROLE_LABELS[user.role] ?? user.role}
            </p>
          </div>
          <button
            type="button"
            title="Se déconnecter"
            aria-label="Se déconnecter"
            onClick={() => void logout()}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

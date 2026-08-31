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
    <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border/60 bg-sidebar/80 text-sidebar-foreground glass">
      <div className="flex h-16 items-center gap-3 px-5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary via-primary to-indigo-400 text-primary-foreground shadow-md shadow-primary/20">
          <ShieldCheck className="size-5" strokeWidth={2.2} />
        </span>
        <div className="leading-tight">
          <p className="text-[15px] font-bold tracking-tight">Assuvo</p>
          <p className="text-[11px] font-medium text-muted-foreground/70">CRM assurance IA</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-7 overflow-y-auto px-3 py-5">
        {navSections.map((section) => (
          <div key={section.label}>
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/60">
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
                        "group relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-200",
                        active
                          ? "bg-primary/8 text-primary shadow-sm shadow-primary/5"
                          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary transition-all duration-300 ease-out",
                          active ? "opacity-100 scale-y-100" : "opacity-0 scale-y-50",
                        )}
                      />
                      <item.icon
                        className={cn(
                          "size-4 transition-all duration-200",
                          active ? "text-primary" : "text-muted-foreground/50 group-hover:text-muted-foreground",
                        )}
                        strokeWidth={active ? 2.2 : 1.8}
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

      <div className="border-t border-sidebar-border/50 p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors hover:bg-sidebar-accent/40">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/15 to-primary/5 text-xs font-bold text-primary ring-1 ring-primary/10">
            {initials(user)}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-semibold">{displayName}</p>
            <p className="truncate text-[11px] font-medium text-muted-foreground/60">
              {ROLE_LABELS[user.role] ?? user.role}
            </p>
          </div>
          <button
            type="button"
            title="Se déconnecter"
            aria-label="Se déconnecter"
            onClick={() => void logout()}
            className="rounded-lg p-1.5 text-muted-foreground/40 transition-all duration-200 hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

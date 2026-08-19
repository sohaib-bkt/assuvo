"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { Lead } from "@/lib/types";
import { useAuth } from "@/lib/auth-context";
import { AdminPanel } from "@/components/dashboard/admin-panel";
import { DashboardStats, LeadsTable } from "@/components/dashboard/leads-table";

export default function DashboardPage() {
  const { user } = useAuth();
  const router = useRouter();

  const { data: leads } = useQuery({
    queryKey: ["leads"],
    queryFn: () => api.get<Lead[]>("/leads"),
    enabled: user?.role === "COURTIER",
  });

  if (!user) {
    return null;
  }

  if (user.role === "SUPER_ADMIN") {
    return <AdminPanel />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Your leads, their calls, and your routing. Each submission triggers an outbound AI
          qualification call.
        </p>
      </div>

      <DashboardStats leads={leads} />

      <div className="flex items-center justify-end">
        <button
          type="button"
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted"
          onClick={() => router.push("/dashboard/pricing")}
        >
          Pricing grid
        </button>
      </div>

      <LeadsTable />
    </div>
  );
}
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Lead } from "@/lib/types";
import { useAuth } from "@/lib/auth-context";
import { AdminPanel } from "@/components/dashboard/admin-panel";
import { PageHeader } from "@/components/dashboard/page-header";
import { DashboardStats, LeadsTable } from "@/components/dashboard/leads-table";

export default function DashboardPage() {
  const { user } = useAuth();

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
      <PageHeader
        title="Tableau de bord"
        description="Vos leads, leurs appels et votre routage. Chaque soumission déclenche automatiquement un appel de qualification par l'agent vocal IA."
      />
      <DashboardStats leads={leads} />
      <LeadsTable />
    </div>
  );
}

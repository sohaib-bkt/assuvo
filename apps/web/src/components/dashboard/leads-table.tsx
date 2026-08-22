"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Inbox, TrendingUp, UserPlus, Users } from "lucide-react";
import { api } from "@/lib/api";
import type { Lead, LeadStatus } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const STATUS_OPTIONS: LeadStatus[] = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "REJECTED",
  "HUMAN_REVIEW",
];

const STATUS_LABELS: Record<LeadStatus, string> = {
  NEW: "Nouveau",
  CONTACTED: "Contacté",
  QUALIFIED: "Qualifié",
  REJECTED: "Refusé",
  HUMAN_REVIEW: "Revue humaine",
};

function statusVariant(status: LeadStatus) {
  switch (status) {
    case "NEW":
      return "secondary" as const;
    case "CONTACTED":
      return "outline" as const;
    case "QUALIFIED":
      return "default" as const;
    case "REJECTED":
      return "destructive" as const;
    default:
      return "outline" as const;
  }
}

const SOURCE_LABELS: Record<string, string> = {
  WEBFORM: "Formulaire web",
  API: "API",
  MANUAL: "Manuel",
};

const INSURANCE_LABELS: Record<string, string> = {
  AUTO: "Auto",
  HABITATION: "Habitation",
  SANTE: "Santé",
  PRO: "Pro",
};

export function leadDisplayName(lead: Pick<Lead, "firstName" | "lastName" | "email">) {
  return [lead.firstName, lead.lastName].filter(Boolean).join(" ").trim();
}

function Avatar({ name }: { name: string }) {
  const parts = name.split(" ");
  const text = (parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "");
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/15 to-primary/5 text-[11px] font-semibold text-primary ring-1 ring-primary/10">
      {text.toUpperCase()}
    </span>
  );
}

type StatTone = "primary" | "emerald" | "sky" | "amber";

const TONE_CLASSES: Record<StatTone, string> = {
  primary: "bg-primary/10 text-primary",
  emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "primary",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: typeof Users;
  tone?: StatTone;
}) {
  return (
    <Card className="card-shadow gap-3 border-border/70 py-5">
      <CardContent className="flex items-start justify-between px-5">
        <div className="space-y-1">
          <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
          <p className="text-3xl font-semibold tracking-tight">{value}</p>
          {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl",
            TONE_CLASSES[tone],
          )}
        >
          <Icon className="size-5" strokeWidth={2} />
        </span>
      </CardContent>
    </Card>
  );
}

export function DashboardStats({ leads }: { leads: Lead[] | undefined }) {
  const total = leads?.length ?? 0;
  const newLeads = leads?.filter((l) => l.status === "NEW").length ?? 0;
  const qualified = leads?.filter((l) => l.status === "QUALIFIED").length ?? 0;
  const rate = total > 0 ? Math.round((qualified / total) * 100) : 0;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Leads au total"
        value={total}
        hint="Depuis tous les canaux"
        icon={Users}
        tone="primary"
      />
      <StatCard
        label="Nouveaux"
        value={newLeads}
        hint="En attente d'appel IA"
        icon={UserPlus}
        tone="sky"
      />
      <StatCard
        label="Qualifiés"
        value={qualified}
        hint="Validés par l'agent vocal"
        icon={CheckCircle2}
        tone="emerald"
      />
      <StatCard
        label="Taux de qualification"
        value={`${rate}%`}
        hint={`${qualified}/${total} leads qualifiés`}
        icon={TrendingUp}
        tone="amber"
      />
    </div>
  );
}

export function LeadsTable() {
  const queryClient = useQueryClient();

  const { data: leads, isLoading } = useQuery({
    queryKey: ["leads"],
    queryFn: () => api.get<Lead[]>("/leads"),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: LeadStatus }) =>
      api.patch<Lead>(`/leads/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leads"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  }

  if (!leads || leads.length === 0) {
    return (
      <Card className="card-shadow border-dashed border-border/80">
        <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted">
            <Inbox className="size-6 text-muted-foreground" />
          </span>
          <div>
            <p className="font-medium">Aucun lead pour le moment</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Les soumissions de vos formulaires apparaîtront ici et déclencheront
              automatiquement un appel de qualification par l’agent IA.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="card-shadow border-border/70 py-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="rounded-tl-lg py-2.5 pl-5 pr-4 font-medium">Contact</th>
              <th className="py-2.5 pr-4 font-medium">Assurance</th>
              <th className="py-2.5 pr-4 font-medium">Source</th>
              <th className="py-2.5 pr-4 font-medium">Statut</th>
              <th className="py-2.5 pr-4 font-medium">Créé le</th>
              <th className="rounded-tr-lg py-2.5 pr-5 font-medium">Changer le statut</th>
            </tr>
          </thead>
          <tbody>
            {leads.map((lead) => {
              const name =
                leadDisplayName(lead) || lead.email || `Lead ${lead.id.slice(0, 8)}`;
              return (
                <tr
                  key={lead.id}
                  className="border-b transition-colors last:border-0 hover:bg-muted/30"
                >
                  <td className="py-3 pl-5 pr-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={name} />
                      <div className="leading-tight">
                        <div className="font-medium">{name}</div>
                        <div className="text-xs text-muted-foreground">
                          {lead.email ?? lead.phone ?? lead.id.slice(0, 8)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    {INSURANCE_LABELS[lead.insuranceType ?? ""] ??
                      lead.insuranceType ??
                      "—"}
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">
                    {SOURCE_LABELS[lead.source] ?? lead.source}
                  </td>
                  <td className="py-3 pr-4">
                    <Badge variant={statusVariant(lead.status)}>
                      {STATUS_LABELS[lead.status]}
                    </Badge>
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">
                    {new Date(lead.createdAt).toLocaleDateString("fr-FR")}
                  </td>
                  <td className="py-3 pr-5">
                    <select
                      aria-label={`Statut de ${name}`}
                      className="cursor-pointer rounded-md border border-input bg-transparent px-2 py-1 text-xs shadow-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50"
                      defaultValue={lead.status}
                      onChange={(event) =>
                        updateStatus.mutate({
                          id: lead.id,
                          status: event.target.value as LeadStatus,
                        })
                      }
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {STATUS_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

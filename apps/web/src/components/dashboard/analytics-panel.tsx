"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Clock,
  Euro,
  Gauge,
  PhoneCall,
  TrendingUp,
} from "lucide-react";
import { api } from "@/lib/api";
import type { RoiAnalytics } from "@/lib/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/dashboard/leads-table";
import { cn } from "@/lib/utils";

const PERIODS = [
  { label: "7 jours", days: 7 },
  { label: "30 jours", days: 30 },
  { label: "90 jours", days: 90 },
  { label: "Tout", days: undefined },
] as const;

const FUNNEL_LABELS: Record<string, string> = {
  leads: "Leads reçus",
  calls: "Appels passés",
  answered: "Appels décrochés",
  applications: "Dossiers créés",
  paid: "Dossiers payés",
};

const INSURANCE_LABELS: Record<string, string> = {
  AUTO: "Auto",
  HABITATION: "Habitation",
  SANTE: "Santé",
  PRO: "Pro",
};

function formatEuros(cents: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

function formatDuration(seconds: number) {
  if (seconds <= 0) return "—";
  const min = Math.floor(seconds / 60);
  const sec = Math.round(seconds % 60);
  return min > 0 ? `${min} min ${sec.toString().padStart(2, "0")}` : `${sec} s`;
}

export function AnalyticsPanel() {
  const [days, setDays] = useState<number | undefined>(30);

  const { data, isLoading } = useQuery({
    queryKey: ["analytics", "roi", days ?? "all"],
    queryFn: () =>
      api.get<RoiAnalytics>(`/analytics/roi${days ? `?days=${days}` : ""}`),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const maxFunnel = Math.max(...data.funnel.map((s) => s.value), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Performance</h1>
          <p className="text-sm text-muted-foreground">
            Entonnoir leads → appels → dossiers → payés et revenus estimés.
          </p>
        </div>
        <div className="flex rounded-full border bg-card p-0.5 shadow-sm">
          {PERIODS.map((period) => (
            <button
              key={period.label}
              type="button"
              onClick={() => setDays(period.days)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                days === period.days
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {period.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Revenu encaissé (estimé)"
          value={formatEuros(data.totals.revenueCents)}
          hint={`${data.totals.applicationsPaid} dossier(s) payé(s)`}
          icon={Euro}
          tone="emerald"
        />
        <StatCard
          label="Taux de décroché"
          value={`${data.rates.answerRatePct}%`}
          hint={`${data.totals.callsAnswered}/${data.totals.callsPlaced} appels répondus`}
          icon={PhoneCall}
          tone="primary"
        />
        <StatCard
          label="Conversion lead → payé"
          value={`${data.rates.leadToPaidPct}%`}
          hint={`${data.totals.leads} leads au total`}
          icon={TrendingUp}
          tone="amber"
        />
        <StatCard
          label="Durée moyenne d'appel"
          value={formatDuration(data.totals.avgCallSeconds)}
          hint={`${data.totals.followUpsSent} relance(s) envoyée(s)`}
          icon={Clock}
          tone="sky"
        />
        <StatCard
          label="Score qualité IA"
          value={data.quality.scoredCalls > 0 ? `${data.quality.avgScorePct}%` : "—"}
          hint={
            data.quality.needsReviewCalls > 0
              ? `${data.quality.needsReviewCalls} appel(s) à revoir`
              : `${data.quality.scoredCalls} appel(s) analysé(s)`
          }
          icon={Gauge}
          tone="primary"
        />
      </div>

      <Card className="card-shadow border-border/70">
        <CardHeader>
          <CardTitle>Entonnoir de conversion</CardTitle>
          <CardDescription>
            Du lead entrant jusqu&apos;au paiement, sur la période sélectionnée.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-3">
            {data.funnel.map((stage, index) => {
              const previous = index > 0 ? data.funnel[index - 1].value : null;
              const stepPct =
                previous != null && previous > 0
                  ? Math.round((stage.value / previous) * 100)
                  : null;
              return (
                <li key={stage.key}>
                  <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium">{FUNNEL_LABELS[stage.key]}</span>
                    <span className="flex items-baseline gap-2">
                      {stepPct != null ? (
                        <span
                          className={cn(
                            "text-xs font-medium",
                            stepPct >= 50 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
                          )}
                        >
                          {stepPct}% de l&apos;étape précédente
                        </span>
                      ) : null}
                      <span className="font-semibold tabular-nums">{stage.value}</span>
                    </span>
                  </div>
                  <div className="h-7 w-full overflow-hidden rounded-lg bg-muted/60">
                    <div
                      className="flex h-full items-center justify-end rounded-lg bg-gradient-to-r from-primary/70 to-primary pr-2 transition-all"
                      style={{
                        width: `${Math.max((stage.value / maxFunnel) * 100, stage.value > 0 ? 6 : 0)}%`,
                      }}
                    >
                      {stage.value > 0 ? (
                        <span className="text-[11px] font-semibold text-primary-foreground">
                          {stage.value}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>

      <Card className="card-shadow border-border/70 py-0">
        <CardHeader className="pt-5">
          <CardTitle>Détail par produit</CardTitle>
          <CardDescription>
            Le revenu estime le tarif de votre grille pour chaque dossier payé.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="rounded-tl-lg py-2.5 pl-5 pr-4 font-medium">Produit</th>
                <th className="py-2.5 pr-4 font-medium">Tarif grille</th>
                <th className="py-2.5 pr-4 font-medium">Leads</th>
                <th className="py-2.5 pr-4 font-medium">Dossiers</th>
                <th className="py-2.5 pr-4 font-medium">Payés</th>
                <th className="rounded-tr-lg py-2.5 pr-5 font-medium">Revenu</th>
              </tr>
            </thead>
            <tbody>
              {data.products.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 pl-5 text-center text-muted-foreground">
                    Aucun lead sur la période.
                  </td>
                </tr>
              ) : (
                data.products.map((product) => (
                  <tr key={product.insuranceType} className="border-b transition-colors last:border-0 hover:bg-muted/30">
                    <td className="py-3 pl-5 pr-4 font-medium">
                      {INSURANCE_LABELS[product.insuranceType] ?? product.insuranceType}
                    </td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {product.priceCents != null ? `${formatEuros(product.priceCents)} / an` : "—"}
                    </td>
                    <td className="py-3 pr-4 tabular-nums">{product.leads}</td>
                    <td className="py-3 pr-4 tabular-nums">{product.applications}</td>
                    <td className="py-3 pr-4 tabular-nums">{product.paid}</td>
                    <td className="py-3 pr-5 font-semibold tabular-nums">
                      {formatEuros(product.revenueCents)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Calculator, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { PricingRule } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INSURANCE_LABELS: Record<string, string> = {
  AUTO: "Auto",
  HABITATION: "Habitation",
  SANTE: "Santé",
  PRO: "Pro",
};

export function PricingPanel() {
  const queryClient = useQueryClient();
  const [insuranceType, setInsuranceType] = useState("AUTO");
  const [price, setPrice] = useState("");

  const { data: rules } = useQuery({
    queryKey: ["pricing"],
    queryFn: () => api.get<PricingRule[]>("/pricing"),
  });

  const upsert = useMutation({
    mutationFn: (body: { insuranceType: string; priceCents: number }) =>
      api.post<PricingRule>("/pricing", body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pricing"] });
      toast.success("Grille tarifaire mise à jour. L'agent IA communiquera ce tarif lors des appels.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    upsert.mutate({
      insuranceType,
      priceCents: Math.round(parseFloat(price) * 100),
    });
  }

  return (
    <Card className="card-shadow border-border/70">
      <CardHeader>
        <CardTitle>Tarifs communiqués par l’agent</CardTitle>
        <CardDescription>
          Ces prix sont cités par l’agent vocal pendant les appels de qualification.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {(rules ?? []).length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border/80 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Calculator className="size-6 text-muted-foreground" />
            </span>
            <div>
              <p className="font-medium">Aucune règle tarifaire</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Ajoutez votre premier tarif ci-dessous pour que l’agent puisse
                répondre aux questions de prix.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {(rules ?? []).map((rule) => (
              <div
                key={rule.id}
                className="card-shadow rounded-xl border border-border/70 bg-card p-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Assurance
                    </p>
                    <p className="font-medium">
                      {INSURANCE_LABELS[rule.insuranceType] ?? rule.insuranceType}
                    </p>
                  </div>
                  <Badge variant={rule.isActive ? "default" : "secondary"}>
                    {rule.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <p className="mt-3 text-2xl font-semibold tracking-tight">
                  {(rule.priceCents / 100).toFixed(2)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    {rule.currency} / an
                  </span>
                </p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="rounded-xl border bg-muted/30 p-4">
          <p className="mb-3 text-sm font-medium">Ajouter / mettre à jour un tarif</p>
          <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]">
            <div className="space-y-2">
              <Label htmlFor="insurance-type">Type d’assurance</Label>
              <Input id="insurance-type" placeholder="AUTO" value={insuranceType} onChange={(e) => setInsuranceType(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="price">Prix annuel (EUR)</Label>
              <Input id="price" type="number" step="0.01" min="0" required placeholder="899.00" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={upsert.isPending || !price}>
                <Plus data-icon="inline-start" />
                {upsert.isPending ? "Enregistrement…" : "Enregistrer"}
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

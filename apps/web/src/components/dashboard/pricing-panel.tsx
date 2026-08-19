"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { PricingRule } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
      toast.success("Pricing grid updated. The AI agent quotes this price during calls.");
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
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          Pricing grid (communicated by the agent during qualification calls)
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {(rules ?? []).map((rule) => (
            <Card key={rule.id}>
              <CardContent className="flex items-center justify-between py-4">
                <div>
                  <div className="font-medium">{rule.insuranceType}</div>
                  <div className="text-sm text-muted-foreground">
                    {(rule.priceCents / 100).toFixed(2)} {rule.currency}
                  </div>
                </div>
                <Badge variant={rule.isActive ? "default" : "secondary"}>
                  {rule.isActive ? "Active" : "Inactive"}
                </Badge>
              </CardContent>
            </Card>
          ))}
        </div>
        {(rules ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">No pricing rules yet — add your first one.</p>
        )}
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="insurance-type">Insurance type</Label>
            <Input id="insurance-type" value={insuranceType} onChange={(e) => setInsuranceType(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="price">Price per year (EUR)</Label>
            <Input id="price" type="number" step="0.01" min="0" required value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={upsert.isPending}>
              {upsert.isPending ? "Saving..." : "Save rule"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
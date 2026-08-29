"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { OrganizationAdmin } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

function maskKey(key: string | null | undefined): string {
  if (!key) return "";
  return `${key.slice(0, 8)}…${key.slice(-4)}`;
}

function StripeEditor({ org }: { org: OrganizationAdmin }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [secretKey, setSecretKey] = useState(org.stripeSecretKey ?? "");
  const [webhookSecret, setWebhookSecret] = useState(org.stripeWebhookSecret ?? "");

  const save = useMutation({
    mutationFn: (body: { stripeSecretKey: string; stripeWebhookSecret: string }) =>
      api.patch(`/platform/organizations/${org.id}/stripe`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "organizations"] });
      toast.success("Stripe config updated");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        {org.stripeSecretKey ? `Stripe (${maskKey(org.stripeSecretKey)})` : "Configurer Stripe"}
      </Button>
    );
  }

  return (
    <div className="space-y-2">
      <Input
        placeholder="sk_test_…"
        value={secretKey}
        onChange={(e) => setSecretKey(e.target.value)}
        className="w-64"
      />
      <Input
        placeholder="whsec_…"
        value={webhookSecret}
        onChange={(e) => setWebhookSecret(e.target.value)}
        className="w-64"
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={save.isPending}
          onClick={() => save.mutate({ stripeSecretKey: secretKey, stripeWebhookSecret: webhookSecret })}
        >
          Enregistrer
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Fermer
        </Button>
      </div>
    </div>
  );
}

export function AdminPanel() {
  const queryClient = useQueryClient();

  const { data: organizations, isLoading } = useQuery({
    queryKey: ["admin", "organizations"],
    queryFn: () => api.get<OrganizationAdmin[]>("/platform/organizations"),
  });

  const toggleActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.patch(`/platform/organizations/${id}/active`, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "organizations"] });
      toast.success("Organization updated");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Platform — organizations</h1>
        <p className="text-sm text-muted-foreground">
          Admin SaaS view. One organization = one broker, fully isolated.
        </p>
      </div>

      <CreateOrganizationForm />

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {organizations?.length ?? 0} organizations
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Twilio number</th>
                    <th className="py-2 pr-4 font-medium">Users / leads</th>
                    <th className="py-2 pr-4 font-medium">Pricing (AUTO)</th>
                    <th className="py-2 pr-4 font-medium">Stripe (per-org)</th>
                    <th className="py-2 pr-4 font-medium">State</th>
                    <th className="py-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(organizations ?? []).map((org) => (
                    <tr key={org.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 font-medium">{org.name}</td>
                      <td className="py-2 pr-4 text-muted-foreground">{org.twilioNumber ?? "—"}</td>
                      <td className="py-2 pr-4 text-muted-foreground">
                        {org._count.users} / {org._count.leads}
                      </td>
                      <td className="py-2 pr-4 text-muted-foreground">
                        {org.pricingRules.find((r) => r.insuranceType === "AUTO")?.isActive
                          ? `${(org.pricingRules.find((r) => r.insuranceType === "AUTO")!.priceCents / 100).toFixed(2)} €`
                          : "—"}
                      </td>
                      <td className="py-2 pr-4">
                        <StripeEditor org={org} />
                      </td>
                      <td className="py-2 pr-4">
                        <Badge variant={org.isActive ? "default" : "destructive"}>
                          {org.isActive ? "Active" : "Suspended"}
                        </Badge>
                      </td>
                      <td className="py-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => toggleActive.mutate({ id: org.id, isActive: !org.isActive })}
                        >
                          {org.isActive ? "Suspend" : "Activate"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function CreateOrganizationForm() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [brokerEmail, setBrokerEmail] = useState("");
  const [brokerPassword, setBrokerPassword] = useState("");
  const [twilioNumber, setTwilioNumber] = useState("");
  const [autoPriceCents, setAutoPriceCents] = useState("");
  const [stripeSecretKey, setStripeSecretKey] = useState("");
  const [stripeWebhookSecret, setStripeWebhookSecret] = useState("");
  const [apiKey, setApiKey] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.post<{ organization: OrganizationAdmin; apiKey: string }>("/platform/organizations", body),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "organizations"] });
      setApiKey(result.apiKey);
      toast.success("Organization created. Save the API key below.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedPrice = autoPriceCents
      ? Math.round(parseFloat(autoPriceCents) * 100)
      : undefined;
    create.mutate({
      name,
      brokerEmail: brokerEmail || undefined,
      brokerPassword: brokerPassword || undefined,
      twilioNumber: twilioNumber || undefined,
      autoPriceCents: parsedPrice,
      stripeSecretKey: stripeSecretKey || undefined,
      stripeWebhookSecret: stripeWebhookSecret || undefined,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          Create broker organization
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="org-name">Organization name</Label>
            <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="broker-email">Broker email (optional)</Label>
            <Input id="broker-email" type="email" value={brokerEmail} onChange={(e) => setBrokerEmail(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="broker-password">Broker password (optional)</Label>
            <Input id="broker-password" type="password" value={brokerPassword} onChange={(e) => setBrokerPassword(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="twilio">Vapi caller number ID</Label>
            <Input id="twilio" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={twilioNumber} onChange={(e) => setTwilioNumber(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="price">AUTO price / year (EUR)</Label>
            <Input id="price" type="number" step="0.01" min="0" value={autoPriceCents} onChange={(e) => setAutoPriceCents(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="stripe-key">Stripe secret key (optional)</Label>
            <Input id="stripe-key" placeholder="sk_live_…" value={stripeSecretKey} onChange={(e) => setStripeSecretKey(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="stripe-webhook">Stripe webhook secret (optional)</Label>
            <Input id="stripe-webhook" placeholder="whsec_…" value={stripeWebhookSecret} onChange={(e) => setStripeWebhookSecret(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={create.isPending}>
              {create.isPending ? "Creating..." : "Create"}
            </Button>
          </div>
        </form>
        {apiKey ? (
          <div className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <span className="font-medium">API key (save it now):</span>{" "}
            <code className="break-all">{apiKey}</code>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
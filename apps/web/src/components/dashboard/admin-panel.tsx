"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Link from "next/link";
import { Settings } from "lucide-react";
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
                    <th className="py-2 pr-4 font-medium">Persistées (config)</th>
                    <th className="py-2 pr-4 font-medium">Pricing (AUTO)</th>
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
                        <div className="flex flex-col gap-1">
                          {org.stripeConfigured ? (
                            <Badge variant="outline" className="w-fit">Stripe ({org.stripeSecretKeyMasked})</Badge>
                          ) : (
                            <Badge variant="secondary" className="w-fit">Stripe —</Badge>
                          )}
                          {org.resendConfigured ? (
                            <Badge variant="outline" className="w-fit">Email résolu</Badge>
                          ) : null}
                          {org.vapiAssistantId ? (
                            <Badge variant="outline" className="w-fit">Assistant IA</Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2 pr-4">
                        <Badge variant={org.isActive ? "default" : "destructive"}>
                          {org.isActive ? "Active" : "Suspended"}
                        </Badge>
                      </td>
                      <td className="py-2">
                        <div className="flex gap-2">
                          <Link href={`/dashboard/admin/organizations/${org.id}`}>
                            <Button variant="outline" size="sm">
                              <Settings className="mr-1 h-3 w-3" />
                              Configuration
                            </Button>
                          </Link>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggleActive.mutate({ id: org.id, isActive: !org.isActive })}
                          >
                            {org.isActive ? "Suspend" : "Activate"}
                          </Button>
                        </div>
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
  const [vapiAssistantId, setVapiAssistantId] = useState("");
  const [resendApiKey, setResendApiKey] = useState("");
  const [resendFrom, setResendFrom] = useState("");
  const [twilioSmsFrom, setTwilioSmsFrom] = useState("");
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
      vapiAssistantId: vapiAssistantId || undefined,
      resendApiKey: resendApiKey || undefined,
      resendFrom: resendFrom || undefined,
      twilioSmsFrom: twilioSmsFrom || undefined,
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
            <Label htmlFor="org-twilio">Vapi caller number ID</Label>
            <Input id="org-twilio" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={twilioNumber} onChange={(e) => setTwilioNumber(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-vapi">Vapi Assistant ID</Label>
            <Input id="org-vapi" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={vapiAssistantId} onChange={(e) => setVapiAssistantId(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-price">AUTO price / year (EUR)</Label>
            <Input id="org-price" type="number" step="0.01" min="0" value={autoPriceCents} onChange={(e) => setAutoPriceCents(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-stripe-key">Stripe secret key (optional)</Label>
            <Input id="org-stripe-key" type="password" placeholder="sk_live_…" value={stripeSecretKey} onChange={(e) => setStripeSecretKey(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-stripe-webhook">Stripe webhook secret (optional)</Label>
            <Input id="org-stripe-webhook" type="password" placeholder="whsec_…" value={stripeWebhookSecret} onChange={(e) => setStripeWebhookSecret(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-resend-key">Resend API key (optional)</Label>
            <Input id="org-resend-key" type="password" placeholder="re_…" value={resendApiKey} onChange={(e) => setResendApiKey(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-resend-from">Resend from (optional)</Label>
            <Input id="org-resend-from" placeholder="Assuvo <noreply@…>" value={resendFrom} onChange={(e) => setResendFrom(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="org-sms-from">Twilio SMS from (optional)</Label>
            <Input id="org-sms-from" placeholder="+33XXXXXXXXX" value={twilioSmsFrom} onChange={(e) => setTwilioSmsFrom(e.target.value)} />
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
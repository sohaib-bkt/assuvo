"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, RotateCcw, Trash2, Webhook } from "lucide-react";
import { api } from "@/lib/api";
import type {
  BrokerWebhookDelivery,
  BrokerWebhookEndpoint,
} from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/dashboard/page-header";
import { cn } from "@/lib/utils";

const EVENT_LABELS: Record<string, string> = {
  "lead.created": "Lead créé",
  "call.completed": "Appel terminé",
  "application.status_changed": "Statut dossier modifié",
  "application.paid": "Dossier payé",
};

const ALL_EVENTS = Object.keys(EVENT_LABELS);

const DELIVERY_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" }> = {
  SUCCESS: { label: "Livré", variant: "default" },
  PENDING: { label: "En attente", variant: "secondary" },
  FAILED: { label: "Échec", variant: "destructive" },
};

export function IntegrationsPanel() {
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>(["lead.created"]);
  const [createdSecret, setCreatedSecret] = useState<{ id: string; secret: string } | null>(null);
  const [openDeliveriesId, setOpenDeliveriesId] = useState<string | null>(null);

  const endpointsQuery = useQuery({
    queryKey: ["webhook-endpoints"],
    queryFn: () => api.get<BrokerWebhookEndpoint[]>("/webhook-endpoints"),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["webhook-endpoints"] });

  const createEndpoint = useMutation({
    mutationFn: (body: { url: string; events: string[] }) =>
      api.post<BrokerWebhookEndpoint & { secret: string }>("/webhook-endpoints", body),
    onSuccess: (endpoint) => {
      toast.success("Webhook créé.");
      setCreatedSecret({ id: endpoint.id, secret: endpoint.secret });
      setUrl("");
      setSelectedEvents(["lead.created"]);
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleActive = useMutation({
    mutationFn: (input: { id: string; isActive: boolean }) =>
      api.patch(`/webhook-endpoints/${input.id}`, { isActive: input.isActive }),
    onSuccess: () => void invalidate(),
    onError: (error: Error) => toast.error(error.message),
  });

  const removeEndpoint = useMutation({
    mutationFn: (id: string) => api.delete(`/webhook-endpoints/${id}`),
    onSuccess: () => {
      toast.success("Webhook supprimé.");
      void invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const replay = useMutation({
    mutationFn: (input: { endpointId: string; deliveryId: string }) =>
      api.post(`/webhook-endpoints/${input.endpointId}/deliveries/${input.deliveryId}/replay`, {}),
    onSuccess: () => {
      toast.success("Rejeu programmé.");
      setTimeout(() => void invalidate(), 1500);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function toggleEvent(event: string) {
    setSelectedEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event],
    );
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!url.trim() || selectedEvents.length === 0) return;
    createEndpoint.mutate({ url: url.trim(), events: selectedEvents });
  }

  const endpoints = endpointsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Intégrations"
        description="Connectez Assuvo à vos outils : chaque événement clé est envoyé en POST signé (HMAC SHA-256) à vos URLs."
      />

      <Card className="card-shadow border-border/70">
        <CardHeader>
          <CardTitle>Ajouter un webhook</CardTitle>
          <CardDescription>
            Le secret est utilisé pour signer chaque livraison
            (en-tête <code className="rounded bg-muted px-1 py-0.5 text-[11px]">x-assuvo-signature</code>).
            Il ne sera affiché qu&apos;une seule fois.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
              <div className="space-y-2">
                <Label htmlFor="webhook-url">URL de destination</Label>
                <Input
                  id="webhook-url"
                  placeholder="https://votre-crm.fr/hooks/assuvo"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={createEndpoint.isPending || !url.trim() || selectedEvents.length === 0}>
                  <Plus data-icon="inline-start" />
                  {createEndpoint.isPending ? "Création…" : "Créer le webhook"}
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Événements</Label>
              <div className="flex flex-wrap gap-2">
                {ALL_EVENTS.map((event) => (
                  <button
                    key={event}
                    type="button"
                    onClick={() => toggleEvent(event)}
                    aria-pressed={selectedEvents.includes(event)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      selectedEvents.includes(event)
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    {EVENT_LABELS[event]}
                  </button>
                ))}
              </div>
            </div>
          </form>

          {createdSecret ? (
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
              <p className="text-sm font-medium">Secret du webhook — copiez-le maintenant</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">
                  {createdSecret.secret}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void navigator.clipboard.writeText(createdSecret.secret);
                    toast.success("Secret copié.");
                    setCreatedSecret(null);
                  }}
                >
                  Copier et masquer
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {endpointsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : endpoints.length === 0 ? (
        <Card className="card-shadow border-dashed border-border/80">
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Webhook className="size-6 text-muted-foreground" />
            </span>
            <div>
              <p className="font-medium">Aucun webhook configuré</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Créez un endpoint ci-dessus pour recevoir les événements de votre
                organisation en temps réel.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {endpoints.map((endpoint) => (
            <EndpointRow
              key={endpoint.id}
              endpoint={endpoint}
              expanded={openDeliveriesId === endpoint.id}
              onToggleExpanded={() =>
                setOpenDeliveriesId(openDeliveriesId === endpoint.id ? null : endpoint.id)
              }
              onToggleActive={(isActive) => toggleActive.mutate({ id: endpoint.id, isActive })}
              onDelete={() => removeEndpoint.mutate(endpoint.id)}
              onReplay={(deliveryId) =>
                replay.mutate({ endpointId: endpoint.id, deliveryId })
              }
              replaying={replay.isPending && replay.variables?.deliveryId != null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function EndpointRow({
  endpoint,
  expanded,
  onToggleExpanded,
  onToggleActive,
  onDelete,
  onReplay,
  replaying,
}: {
  endpoint: BrokerWebhookEndpoint;
  expanded: boolean;
  onToggleExpanded: () => void;
  onToggleActive: (isActive: boolean) => void;
  onDelete: () => void;
  onReplay: (deliveryId: string) => void;
  replaying: boolean;
}) {
  return (
    <Card className="card-shadow border-border/70">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Badge variant={endpoint.isActive ? "default" : "outline"}>
                {endpoint.isActive ? "Actif" : "Inactif"}
              </Badge>
              <span className="truncate text-sm font-medium">{endpoint.url}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {endpoint.events.map((event) => (
                <Badge key={event} variant="secondary" className="text-[11px]">
                  {EVENT_LABELS[event] ?? event}
                </Badge>
              ))}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => onToggleActive(!endpoint.isActive)}>
              {endpoint.isActive ? "Désactiver" : "Activer"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={onToggleExpanded}
              aria-expanded={expanded}
            >
              Livraisons ({endpoint._count.deliveries})
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              title="Supprimer"
              onClick={onDelete}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>

        {expanded ? <DeliveriesList endpointId={endpoint.id} onReplay={onReplay} replaying={replaying} /> : null}
      </CardContent>
    </Card>
  );
}

function DeliveriesList({
  endpointId,
  onReplay,
  replaying,
}: {
  endpointId: string;
  onReplay: (deliveryId: string) => void;
  replaying: boolean;
}) {
  const { data: deliveries, isLoading } = useQuery({
    queryKey: ["webhook-endpoints", endpointId, "deliveries"],
    queryFn: () => api.get<BrokerWebhookDelivery[]>(`/webhook-endpoints/${endpointId}/deliveries`),
  });

  if (isLoading) {
    return <p className="pt-2 text-xs text-muted-foreground">Chargement des livraisons…</p>;
  }

  const rows = deliveries ?? [];
  if (rows.length === 0) {
    return <p className="pt-2 text-xs text-muted-foreground">Aucune livraison pour le moment.</p>;
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b bg-muted/40 text-left uppercase tracking-wide text-muted-foreground">
            <th className="px-3 py-2 font-medium">Événement</th>
            <th className="px-3 py-2 font-medium">Statut</th>
            <th className="px-3 py-2 font-medium">Essais</th>
            <th className="px-3 py-2 font-medium">Détail</th>
            <th className="px-3 py-2 font-medium">Date</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((delivery) => {
            const status = DELIVERY_STATUS[delivery.status];
            return (
              <tr key={delivery.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-mono">{delivery.event}</td>
                <td className="px-3 py-2">
                  <Badge variant={status?.variant ?? "outline"}>{status?.label ?? delivery.status}</Badge>
                </td>
                <td className="px-3 py-2 tabular-nums">{delivery.attempts}</td>
                <td className="max-w-52 truncate px-3 py-2 text-muted-foreground">
                  {delivery.error ?? (delivery.responseStatus ? `HTTP ${delivery.responseStatus}` : "—")}
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {new Date(delivery.createdAt).toLocaleString("fr-FR")}
                </td>
                <td className="px-3 py-2 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={replaying || delivery.status === "PENDING"}
                    onClick={() => onReplay(delivery.id)}
                  >
                    <RotateCcw data-icon="inline-start" />
                    Rejouer
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

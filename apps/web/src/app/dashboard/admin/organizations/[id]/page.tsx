"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, ArrowLeft, Save } from "lucide-react";
import { api } from "@/lib/api";
import type { OrganizationConfig } from "@/lib/types";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export default function OrganizationConfigPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [twilioNumber, setTwilioNumber] = useState("");
  const [vapiAssistantId, setVapiAssistantId] = useState("");
  const [vapiApiKey, setVapiApiKey] = useState("");
  const [stripeSecretKey, setStripeSecretKey] = useState("");
  const [stripeWebhookSecret, setStripeWebhookSecret] = useState("");
  const [resendApiKey, setResendApiKey] = useState("");
  const [resendFrom, setResendFrom] = useState("");
  const [twilioSmsFrom, setTwilioSmsFrom] = useState("");

  const { data: config, isLoading } = useQuery({
    queryKey: ["admin", "org-config", id],
    queryFn: () => api.get<OrganizationConfig>(`/platform/organizations/${id}/config`),
    enabled: Boolean(id) && user?.role === "SUPER_ADMIN",
  });

  useEffect(() => {
    if (!config) return;
    setTwilioNumber(config.twilioNumber ?? "");
    setVapiAssistantId(config.vapiAssistantId ?? "");
    setResendFrom(config.resendFrom ?? "");
    setTwilioSmsFrom(config.twilioSmsFrom ?? "");
  }, [config]);

  const save = useMutation({
    mutationFn: (body: Record<string, string | undefined>) =>
      api.patch(`/platform/organizations/${id}/config`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "org-config", id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "organizations"] });
      toast.success("Configuration enregistrée");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!user || user.role !== "SUPER_ADMIN") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground">Accès réservé à l'administrateur de la plateforme.</p>
        <Button variant="outline" onClick={() => router.push("/dashboard")}>
          Retour
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (!config) {
    return (
      <div className="space-y-4">
        <p className="text-destructive">Organisation introuvable.</p>
        <Button variant="outline" onClick={() => router.push("/dashboard")}>
          Retour
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.push("/dashboard")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold">Configuration — {config.name}</h1>
            <p className="text-muted-foreground">
              Assistant IA, voix, SMS, email et paiement. Chaque valeur vide utilise la
              configuration par défaut de la plateforme.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assistant vocal (Vapi)</CardTitle>
            <CardDescription>
              L'assistant appelé pendant la qualification. Vide = assistant par défaut de la plateforme.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cfg-vapi">Vapi Assistant ID</Label>
              <Input
                id="cfg-vapi"
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                value={vapiAssistantId}
                onChange={(e) => setVapiAssistantId(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cfg-vapi-key">Vapi API key (clé secrète)</Label>
              <Input
                id="cfg-vapi-key"
                type="password"
                placeholder={
                  config.vapiApiKeyMasked
                    ? `Conserver la clé actuelle (${config.vapiApiKeyMasked})`
                    : "Clé API Vapi de l'organisation"
                }
                value={vapiApiKey}
                onChange={(e) => setVapiApiKey(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Requise — sans elle, les appels de cette organisation sont ignorés.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cfg-twilio">Numéro d'appelant (format E.164)</Label>
              <Input
                id="cfg-twilio"
                placeholder="+33612345678"
                value={twilioNumber}
                onChange={(e) => setTwilioNumber(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Paiement (Stripe)</CardTitle>
            <CardDescription>
              Liens de paiement des prospects. Vide = STRIPE_SECRET_KEY plateforme.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              Status:{" "}
              {config.stripeConfigured ? (
                <Badge className="bg-emerald-100 text-emerald-800">{config.stripeSecretKeyMasked}</Badge>
              ) : (
                <Badge variant="secondary">Non configuré — clé plateforme</Badge>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="cfg-stripe-key">Stripe secret key (sk_live_… / sk_test_…)</Label>
              <Input
                id="cfg-stripe-key"
                type="password"
                placeholder={config.stripeConfigured ? "Conserver la clé actuelle" : "sk_live_…"}
                value={stripeSecretKey}
                onChange={(e) => setStripeSecretKey(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Laisser vide pour conserver la clé actuelle. Effacer pour revenir à la clé plateforme.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cfg-stripe-webhook">Stripe webhook secret (whsec_…)</Label>
              <Input
                id="cfg-stripe-webhook"
                type="password"
                placeholder={config.stripeWebhookSecretConfigured ? "Conserver le secret actuel" : "whsec_…"}
                value={stripeWebhookSecret}
                onChange={(e) => setStripeWebhookSecret(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Endpoint : https://api.assuvo.online/api/webhooks/stripe
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Email (Resend)</CardTitle>
            <CardDescription>
              Emails envoyés aux prospects (lien sécurisé, paiement, contrat). Vide = RESEND_API_KEY plateforme.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              Status:{" "}
              {config.resendConfigured ? (
                <Badge className="bg-emerald-100 text-emerald-800">{config.resendApiKeyMasked}</Badge>
              ) : (
                <Badge variant="secondary">Non configuré — clé plateforme</Badge>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="cfg-resend-key">Resend API key (re_…)</Label>
              <Input
                id="cfg-resend-key"
                type="password"
                placeholder={config.resendConfigured ? "Conserver la clé actuelle" : "re_…"}
                value={resendApiKey}
                onChange={(e) => setResendApiKey(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cfg-resend-from">Resend from (expéditeur)</Label>
              <Input
                id="cfg-resend-from"
                placeholder="Nom <noreply@assuvo.online>"
                value={resendFrom}
                onChange={(e) => setResendFrom(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Actuel : {config.resendFrom ?? "défaut plateforme"}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">SMS (Twilio)</CardTitle>
            <CardDescription>
              Numéro d'expéditeur SMS vers les prospects. Vide = TWILIO_SMS_FROM plateforme.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              Status:{" "}
              {config.twilioSmsFrom ? (
                <Badge className="bg-emerald-100 text-emerald-800">{config.twilioSmsFrom}</Badge>
              ) : (
                <Badge variant="secondary">Non configuré — numéro plateforme</Badge>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="cfg-sms-from">Twilio SMS from (format E.164)</Label>
              <Input
                id="cfg-sms-from"
                placeholder="+33611223344"
                value={twilioSmsFrom}
                onChange={(e) => setTwilioSmsFrom(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Doit être possédé par le compte Twilio de la plateforme.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="flex items-center justify-between py-4">
          <p className="text-sm text-muted-foreground">
            Vider un champ secret (clé) pour réinitialiser cette valeur à la plateforme.
          </p>
          <Button
            onClick={() =>
              save.mutate({
                twilioNumber: twilioNumber.trim() || undefined,
                vapiAssistantId: vapiAssistantId.trim() || undefined,
                vapiApiKey: vapiApiKey.trim() || undefined,
                stripeSecretKey: stripeSecretKey.trim() || undefined,
                stripeWebhookSecret: stripeWebhookSecret.trim() || undefined,
                resendApiKey: resendApiKey.trim() || undefined,
                resendFrom: resendFrom.trim() || undefined,
                twilioSmsFrom: twilioSmsFrom.trim() || undefined,
              })
            }
            disabled={save.isPending}
          >
            {save.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Enregistrement…
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Enregistrer la configuration
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
"use client";

import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FileText,
  Upload,
  Trash2,
  CheckCircle,
  AlertCircle,
  Loader2,
  MessageSquare,
  Sparkles,
  Settings,
  Phone,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";
import { api, postForm } from "@/lib/api";
import type { Organization, OrganizationVoiceStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface KnowledgeDoc {
  id: string;
  name: string;
  sourceType: string;
  status: string;
  chunkCount: number;
  createdAt: string;
  error?: string;
}

interface VapiSearchResult {
  results: Array<{
    content: string;
    source: string;
    score: number;
  }>;
}

interface AssistantConfig {
  vapiAssistantId?: string;
  twilioNumber?: string;
  vapiApiKeyMasked?: string | null;
}

interface OrgStripeConfig {
  stripeConfigured: boolean;
  stripeSecretKeyMasked?: string | null;
  stripeWebhookSecretConfigured?: boolean;
}

export function AssistantsPanel() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [testQuestion, setTestQuestion] = useState("");
  const [testResult, setTestResult] = useState<VapiSearchResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [vapiAssistantId, setVapiAssistantId] = useState("");
  const [twilioNumber, setTwilioNumber] = useState("");
  const [vapiApiKey, setVapiApiKey] = useState("");
  const [stripeSecretKey, setStripeSecretKey] = useState("");
  const [stripeWebhookSecret, setStripeWebhookSecret] = useState("");

  const { data: org } = useQuery({
    queryKey: ["organization"],
    queryFn: () => api.get<Organization>("/organizations/me"),
  });

  const { data: voiceStatus } = useQuery({
    queryKey: ["voice-status"],
    queryFn: () => api.get<OrganizationVoiceStatus>("/organizations/me/voice-status"),
  });

  const { data: assistantConfig } = useQuery({
    queryKey: ["assistant-config"],
    queryFn: () => api.get<AssistantConfig>("/organizations/me/assistant-config"),
  });

  const { data: stripeConfig } = useQuery({
    queryKey: ["org-stripe-config"],
    queryFn: () => api.get<OrgStripeConfig>("/organizations/me/stripe"),
  });

  useEffect(() => {
    if (assistantConfig) {
      setVapiAssistantId(assistantConfig.vapiAssistantId ?? "");
      setTwilioNumber(assistantConfig.twilioNumber ?? "");
    }
  }, [assistantConfig]);

  const { data: docs = [], isLoading: docsLoading } = useQuery({
    queryKey: ["knowledge-docs"],
    queryFn: () => api.get<KnowledgeDoc[]>("/knowledge"),
  });

  const uploadMutation = useMutation({
    mutationFn: (formData: FormData) => postForm("/knowledge/upload", formData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["knowledge-docs"] });
    },
    onError: (error: Error) => {
      toast.error(`Échec de l'ajout du document: ${error.message}`);
    },
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: string) => api.delete(`/knowledge/${docId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["knowledge-docs"] });
    },
  });

  const testSearchMutation = useMutation({
    mutationFn: (question: string) =>
      api.post<VapiSearchResult>("/knowledge/vapi/search", {
        question,
        organizationId: org?.id ?? "",
        topK: 3,
      }),
    onSuccess: (data) => {
      setTestResult(data);
      setIsTesting(false);
    },
    onError: () => {
      setIsTesting(false);
    },
  });

  const saveAssistantConfigMutation = useMutation({
    mutationFn: (config: Partial<AssistantConfig> & { vapiApiKey?: string }) =>
      api.patch("/organizations/me/assistant-config", config),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assistant-config"] });
      queryClient.invalidateQueries({ queryKey: ["voice-status"] });
      setVapiApiKey("");
      toast.success("Configuration de l'assistant enregistrée");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const verifyVoiceMutation = useMutation({
    mutationFn: () =>
      api.post<{ ok: boolean; assistantName?: string | null; error?: string }>(
        "/organizations/me/voice-verify",
        {},
      ),
    onSuccess: (data) => {
      if (data.ok) {
        toast.success(
          `Assistant vérifié${data.assistantName ? ` — ${data.assistantName}` : ""}`,
        );
      } else {
        toast.error(`Vérification échouée: ${data.error ?? "erreur inconnue"}`);
      }
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveStripeConfigMutation = useMutation({
    mutationFn: (config: { stripeSecretKey?: string; stripeWebhookSecret?: string }) =>
      api.patch("/organizations/me/stripe", config),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["org-stripe-config"] });
      toast.success("Configuration Stripe enregistrée");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const sourceType = file.name.endsWith(".pdf")
      ? "PDF"
      : file.name.endsWith(".md")
        ? "MD"
        : file.name.endsWith(".csv")
          ? "CSV"
          : "TEXT";

    const formData = new FormData();
    formData.append("file", file);
    formData.append("sourceType", sourceType);

    uploadMutation.mutate(formData);
  };

  const handleTestSearch = () => {
    if (!testQuestion.trim() || !org?.id) return;
    setIsTesting(true);
    testSearchMutation.mutate(testQuestion);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "READY":
        return <Badge className="bg-emerald-100 text-emerald-800">Prêt</Badge>;
      case "PROCESSING":
        return <Badge className="bg-amber-100 text-amber-800">Traitement…</Badge>;
      case "FAILED":
        return <Badge className="bg-destructive/10 text-destructive">Échec</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Assistant IA & Base de connaissances</h1>
          <p className="text-muted-foreground">
            Assistant vocal SaaS géré par la plateforme. Gérez vos documents, testez la recherche
            et l'isolation par organisation.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge className="bg-primary/10 text-primary" variant="outline">
            <Sparkles className="mr-1 h-3 w-3" />
            SaaS · Isolation par organisation
          </Badge>
        </div>
      </div>

      <Tabs defaultValue="knowledge" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="knowledge">
            <FileText className="mr-2 h-4 w-4" />
            Base de connaissances
          </TabsTrigger>
          <TabsTrigger value="configuration">
            <Settings className="mr-2 h-4 w-4" />
            Configuration
          </TabsTrigger>
          <TabsTrigger value="test">
            <MessageSquare className="mr-2 h-4 w-4" />
            Test & Débogage
          </TabsTrigger>
        </TabsList>

        <TabsContent value="knowledge" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  Documents indexés
                </CardTitle>
                <CardDescription>
                  PDF, Markdown, CSV, Texte. Chaque document est découpé, vectorisé et stocké dans Pinecone.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="file"
                  id="file-upload"
                  ref={fileInputRef}
                  accept=".pdf,.md,.csv,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <Button onClick={() => fileInputRef.current?.click()}>
                  <Upload className="mr-2 h-4 w-4" />
                  Ajouter un document
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {docsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : docs.length === 0 ? (
                <div className="text-center py-8">
                  <FileText className="h-12 w-12 mx-auto text-muted-foreground/50" />
                  <p className="mt-2 text-muted-foreground">Aucun document pour l'instant</p>
                  <p className="text-sm text-muted-foreground">
                    Ajoutez un PDF, Markdown, CSV ou fichier texte pour commencer.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {docs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between p-3 rounded-lg border"
                    >
                      <div className="flex items-center gap-3">
                        <FileText className="h-5 w-5 text-muted-foreground" />
                        <div>
                          <p className="font-medium">{doc.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {doc.sourceType} · {doc.chunkCount} chunks · {getStatusBadge(doc.status)}
                          </p>
                          {doc.error && (
                            <p className="text-xs text-destructive mt-1">{doc.error}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">
                          {new Date(doc.createdAt).toLocaleDateString("fr-FR")}
                        </Badge>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => deleteDocMutation.mutate(doc.id)}
                          disabled={deleteDocMutation.isPending}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {uploadMutation.isPending && (
            <Card className="border-primary">
              <CardContent className="py-3">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <div className="flex-1">
                    <p className="font-medium">Traitement du document en cours…</p>
                    <Progress value={50} className="h-2" />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="configuration" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Phone className="h-5 w-5" />
                Assistant vocal (Vapi)
              </CardTitle>
              <CardDescription>
                Configuration de votre organisation : l'assistant IA utilise cet ID et ce numéro
                d'appelant pendant les appels vers vos prospects. Propre à votre organisation.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2">
                Status:{" "}
                {voiceStatus?.configured ? (
                  <Badge className="bg-emerald-100 text-emerald-800">Configuré</Badge>
                ) : (
                  <Badge variant="secondary">Non configuré — appels ignorés</Badge>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="config-vapi-key">Vapi API key (clé secrète)</Label>
                <Input
                  id="config-vapi-key"
                  type="password"
                  placeholder={
                    voiceStatus?.vapiApiKeyMasked
                      ? `Conserver la clé actuelle (${voiceStatus.vapiApiKeyMasked})`
                      : "Clé API Vapi de l'organisation"
                  }
                  value={vapiApiKey}
                  onChange={(e) => setVapiApiKey(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Requise — sans elle, les appels de votre organisation sont ignorés.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="config-assistant-id">Vapi Assistant ID</Label>
                <Input
                  id="config-assistant-id"
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  value={vapiAssistantId}
                  onChange={(e) => setVapiAssistantId(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Trouvez cet ID dans votre dashboard Vapi → Assistants → votre assistant.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="config-caller-number">Numéro d'appelant (format E.164)</Label>
                <Input
                  id="config-caller-number"
                  placeholder="+33612345678"
                  value={twilioNumber}
                  onChange={(e) => setTwilioNumber(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Le numéro depuis lequel l'assistant appelle vos prospects.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  onClick={() =>
                    saveAssistantConfigMutation.mutate({
                      vapiApiKey: vapiApiKey.trim() || undefined,
                      vapiAssistantId: vapiAssistantId.trim() || undefined,
                      twilioNumber: twilioNumber.trim() || undefined,
                    })
                  }
                  disabled={saveAssistantConfigMutation.isPending}
                >
                  {saveAssistantConfigMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Enregistrement…
                    </>
                  ) : (
                    "Enregistrer l'assistant"
                  )}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => verifyVoiceMutation.mutate()}
                  disabled={verifyVoiceMutation.isPending}
                >
                  {verifyVoiceMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Vérification…
                    </>
                  ) : (
                    "Vérifier"
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                Paiement Stripe
              </CardTitle>
              <CardDescription>
                Clés Stripe de votre organisation. Les liens de paiement des prospects utilisent
                ces clés (sinon la clé par défaut de la plateforme).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2">
                Status:{" "}
                {stripeConfig?.stripeConfigured ? (
                  <Badge className="bg-emerald-100 text-emerald-800">
                    Configuré ({stripeConfig?.stripeSecretKeyMasked})
                  </Badge>
                ) : (
                  <Badge variant="secondary">Non configuré — clé plateforme utilisée</Badge>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="config-stripe-key">Stripe secret key (sk_live_… / sk_test_…)</Label>
                <Input
                  id="config-stripe-key"
                  type="password"
                  placeholder="sk_live_…"
                  value={stripeSecretKey}
                  onChange={(e) => setStripeSecretKey(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Ne laissez vide que si vous souhaitez effacer la clé de l'organisation.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="config-stripe-webhook">Stripe webhook secret (whsec_…)</Label>
                <Input
                  id="config-stripe-webhook"
                  type="password"
                  placeholder="whsec_…"
                  value={stripeWebhookSecret}
                  onChange={(e) => setStripeWebhookSecret(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Endpoint webhook : https://api.assuvo.online/api/webhooks/stripe
                </p>
              </div>
              <Button
                onClick={() =>
                  saveStripeConfigMutation.mutate({
                    stripeSecretKey: stripeSecretKey.trim() || undefined,
                    stripeWebhookSecret: stripeWebhookSecret.trim() || undefined,
                  })
                }
                disabled={saveStripeConfigMutation.isPending}
              >
                {saveStripeConfigMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Enregistrement…
                  </>
                ) : (
                  "Enregistrer Stripe"
                )}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="test" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5" />
                Test de recherche sémantique
              </CardTitle>
              <CardDescription>
                Testez la recherche vectorielle comme le ferait l'assistant Vapi pendant un appel.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="test-question">Question de test</Label>
                <Textarea
                  id="test-question"
                  placeholder="Ex: Quels sont les tarifs pour l'assurance auto ?"
                  value={testQuestion}
                  onChange={(e) => setTestQuestion(e.target.value)}
                  rows={3}
                />
              </div>
              <Button
                onClick={handleTestSearch}
                disabled={isTesting || !testQuestion.trim() || !org?.id}
              >
                {isTesting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Recherche…
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-4 w-4" />
                    Rechercher
                  </>
                )}
              </Button>

              {testResult && (
                <div className="space-y-3">
                  <h4 className="font-medium">Résultats ({testResult.results.length})</h4>
                  {testResult.results.map((result, i) => (
                    <Card key={i} className="border-primary/20">
                      <CardContent className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Badge variant="outline">
                            Score: {(result.score * 100).toFixed(0)}%
                          </Badge>
                          <Badge variant="secondary">{result.source}</Badge>
                        </div>
                        <pre className="whitespace-pre-wrap text-sm bg-muted p-3 rounded">
                          {result.content.slice(0, 800)}
                          {result.content.length > 800 ? "…" : ""}
                        </pre>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5" />
                Checklist de configuration
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <ChecklistItem
                label="Assistant IA géré par la plateforme (SaaS)"
                done={true}
              />
              <ChecklistItem
                label="Base de connaissances isolée par organisation"
                done={true}
              />
              <ChecklistItem
                label="Assistant IA configuré pour cette organisation"
                done={Boolean(voiceStatus?.configured)}
              />
              <ChecklistItem
                label="Stripe configuré pour cette organisation"
                done={Boolean(stripeConfig?.stripeConfigured)}
              />
              <ChecklistItem
                label="Documents indexés dans la base de connaissances"
                done={docs.length > 0}
              />
              <ChecklistItem
                label="Test de recherche sémantique fonctionnel"
                done={testResult !== null && testResult.results.length > 0}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ChecklistItem({ label, done }: { label: string; done: boolean }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30">
      {done ? (
        <CheckCircle className="h-5 w-5 text-emerald-500 flex-shrink-0" />
      ) : (
        <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0" />
      )}
      <span className={cn("text-sm", done ? "text-foreground" : "text-muted-foreground")}>
        {label}
      </span>
    </div>
  );
}
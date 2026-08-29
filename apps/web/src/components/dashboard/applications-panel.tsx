"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, getStoredTokens } from "@/lib/api";
import type {
  ApplicationStatus,
  AuditEntry,
  BrokerApplication,
  BrokerApplicationDetail,
  BrokerCall,
  BrokerCallQuality,
  ConsistencyIssue,
  DocumentStatus,
  DocumentVerification,
  FollowUpChannel,
  OcrStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/dashboard/page-header";

const STATUS_FILTERS: Array<{ value: ApplicationStatus | ""; label: string }> = [
  { value: "", label: "Tous" },
  { value: "DOCUMENTS_PENDING", label: "Documents attendus" },
  { value: "DOCUMENTS_RECEIVED", label: "À vérifier" },
  { value: "AWAITING_VALIDATION", label: "Docs validés" },
  { value: "VALIDATED", label: "Validés" },
];

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  IN_PROGRESS: "En cours",
  DOCUMENTS_PENDING: "Documents attendus",
  DOCUMENTS_RECEIVED: "Documents reçus",
  AWAITING_VALIDATION: "En attente validation",
  VALIDATED: "Validé",
  PAID: "Payé",
  CONTRACT_SENT: "Contrat envoyé",
  COMPLETED: "Terminé",
};

function statusVariant(status: ApplicationStatus) {
  switch (status) {
    case "DOCUMENTS_PENDING":
      return "destructive" as const;
    case "DOCUMENTS_RECEIVED":
    case "AWAITING_VALIDATION":
      return "default" as const;
    case "VALIDATED":
    case "PAID":
    case "CONTRACT_SENT":
    case "COMPLETED":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

const CALL_STATUS_LABELS: Record<string, string> = {
  INITIATED: "Initié",
  RINGING: "Sonnerie",
  ANSWERED: "Répondu",
  COMPLETED: "Terminé",
  FAILED: "Échoué",
  SKIPPED: "Ignoré",
};

const NEXT_STATUSES: ApplicationStatus[] = [
  "AWAITING_VALIDATION",
  "VALIDATED",
  "PAID",
  "CONTRACT_SENT",
  "COMPLETED",
];

// Mirrors the backend dossier state machine (applications.service.ts) so the
// buttons only offer legal transitions — money/contract stages require the
// dossier to have been validated first.
const FLOW_ORDER: ApplicationStatus[] = [
  "IN_PROGRESS",
  "DOCUMENTS_PENDING",
  "DOCUMENTS_RECEIVED",
  "AWAITING_VALIDATION",
  "VALIDATED",
  "PAID",
  "CONTRACT_SENT",
  "COMPLETED",
];

function canTransition(from: ApplicationStatus, to: ApplicationStatus): boolean {
  if (from === to) return true;
  const fi = FLOW_ORDER.indexOf(from);
  const ti = FLOW_ORDER.indexOf(to);
  if (fi < 0 || ti < 0) return false;
  if (ti > fi) {
    if (to === "PAID") return from === "VALIDATED" || from === "PAID";
    if (to === "CONTRACT_SENT")
      return from === "VALIDATED" || from === "PAID";
    if (to === "COMPLETED") return from === "PAID" || from === "CONTRACT_SENT";
    return true;
  }
  // Backward moves: only re-open to collect more documents.
  return to === "IN_PROGRESS" || to === "DOCUMENTS_PENDING";
}

export function ApplicationsPanel() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | "">("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["applications", statusFilter],
    queryFn: () =>
      api.get<BrokerApplication[]>(
        `/applications${statusFilter ? `?status=${statusFilter}` : ""}`,
      ),
  });

  const detailQuery = useQuery({
    queryKey: ["applications", selectedId],
    queryFn: () => api.get<BrokerApplicationDetail>(`/applications/${selectedId}`),
    enabled: Boolean(selectedId),
  });

  const reviewDocument = useMutation({
    mutationFn: (input: { applicationId: string; documentId: string; decision: DocumentStatus }) =>
      api.post(
        `/applications/${input.applicationId}/documents/${input.documentId}/review`,
        { decision: input.decision },
      ),
    onSuccess: (_data, input) => {
      toast.success(
        input.decision === "VALIDATED"
          ? "Document validé."
          : "Document refusé — le dossier repasse en « documents attendus ».",
      );
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateStatus = useMutation({
    mutationFn: (input: { id: string; status: ApplicationStatus }) =>
      api.patch(`/applications/${input.id}/status`, { status: input.status }),
    onSuccess: () => {
      toast.success("Statut du dossier mis à jour.");
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const applications = useMemo(() => listQuery.data ?? [], [listQuery.data]);
  const detail = detailQuery.data;

  const pendingReviewCount = useMemo(
    () => applications.filter((a) => a.status === "DOCUMENTS_RECEIVED").length,
    [applications],
  );


  return (
    <div className="space-y-4">
      <PageHeader
        title="Dossiers clients"
        description="Vérifiez les documents, consultez les appels et faites avancer vos dossiers."
      >
        {pendingReviewCount > 0 ? (
          <Badge variant="destructive" className="h-6 px-2.5">
            {pendingReviewCount} à vérifier
          </Badge>
        ) : null}
      </PageHeader>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((filter) => (
          <Button
            key={filter.value || "all"}
            size="sm"
            variant={statusFilter === filter.value ? "default" : "outline"}
            className="rounded-full"
            onClick={() => setStatusFilter(filter.value)}
          >
            {filter.label}
          </Button>
        ))}
      </div>

      {listQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : applications.length === 0 ? (
        <Card className="card-shadow border-dashed border-border/80">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Aucun dossier pour le moment. Les dossiers apparaissent ici dès que
            l&apos;agent envoie un lien sécurisé à un prospect.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {applications.map((application) => {
            const selected = selectedId === application.id;
            return (
            <button
              key={application.id}
              type="button"
              onClick={() =>
                setSelectedId(selected ? null : application.id)
              }
              aria-pressed={selected}
              className={`card-shadow w-full rounded-xl border bg-card p-4 text-left transition-all hover:bg-muted/40 ${
                selected
                  ? "border-primary/50 ring-2 ring-primary/20"
                  : "border-border/70"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <RowAvatar name={application.clientName} />
                  <span className="font-medium">
                    {application.clientName || "Client inconnu"}
                  </span>
                  <Badge variant={statusVariant(application.status)}>
                    {STATUS_LABELS[application.status]}
                  </Badge>
                  {application.score != null ? (
                    <ScoreBadge score={application.score} />
                  ) : null}
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Assurance {application.insuranceType ?? "-"}</span>
                  <span>•</span>
                  <span>
                    Documents {application.documentsValidated}/
                    {application.documentsTotal} validés
                    {application.documentsRejected > 0
                      ? `, ${application.documentsRejected} refusé(s)`
                      : ""}
                  </span>
                  {application.lastCallStatus ? (
                    <>
                      <span>•</span>
                      <Badge variant="outline" className="text-[11px]">
                        Appel {CALL_STATUS_LABELS[application.lastCallStatus] ?? application.lastCallStatus}
                      </Badge>
                    </>
                  ) : null}
                </div>
              </div>
            </button>
            );
          })}
        </div>
      )}

      {selectedId && (detailQuery.isLoading || !detail) ? (
        <Skeleton className="h-72 w-full" />
      ) : null}

      {selectedId && detail ? (
        <DossierDetail
          detail={detail}
          reviewingDocument={reviewDocument.isPending}
          onReview={(documentId, decision) =>
            reviewDocument.mutate({
              applicationId: detail.id,
              documentId,
              decision,
            })
          }
          updatingStatus={updateStatus.isPending}
          onUpdateStatus={(status) => updateStatus.mutate({ id: detail.id, status })}
          currentStatusPending={updateStatus.variables?.status === detail.status}
        />
      ) : null}
    </div>
  );
}

interface DossierDetailProps {
  detail: BrokerApplicationDetail;
  reviewingDocument: boolean;
  onReview: (documentId: string, decision: DocumentStatus) => void;
  updatingStatus: boolean;
  onUpdateStatus: (status: ApplicationStatus) => void;
  currentStatusPending: boolean;
}

function DossierDetail({
  detail,
  reviewingDocument,
  onReview,
  updatingStatus,
  onUpdateStatus,
  currentStatusPending,
}: DossierDetailProps) {
  const client = detail.lead?.client;
  const latestLink = detail.secureLinks[0];
  const formDataEntries = detail.formData
    ? Object.entries(detail.formData).filter(([, v]) => v !== null && v !== "")
    : [];

  const remainingNext = NEXT_STATUSES.filter(
    (s) => s !== detail.status && canTransition(detail.status, s),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Client & dossier</CardTitle>
          <CardDescription>
            Assurance {detail.lead?.insuranceType ?? "-"} · créé le{" "}
            {new Date(detail.createdAt).toLocaleDateString("fr-FR")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <InfoRow
              label="Nom"
              value={[client?.firstName, client?.lastName].filter(Boolean).join(" ") ||
                [detail.lead?.firstName, detail.lead?.lastName].filter(Boolean).join(" ")}
            />
            <InfoRow label="Email" value={client?.email ?? detail.lead?.email} />
            <InfoRow label="Téléphone" value={client?.phone ?? detail.lead?.phone} />
            <InfoRow
              label="Lien sécurisé"
              value={
                latestLink
                  ? latestLink.revokedAt
                    ? "Révoqué"
                    : `Expire le ${new Date(latestLink.expiresAt).toLocaleDateString("fr-FR")}${latestLink.usedAt ? " · ouvert par le client" : ""}`
                  : "Aucun lien envoyé"
              }
            />
          </div>

          {formDataEntries.length > 0 ? (
            <div className="rounded-md border bg-muted/30 p-3">
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Informations saisies par le client
              </p>
              <ul className="space-y-0.5">
                {formDataEntries.map(([key, value]) => (
                  <li key={key} className="text-xs">
                    <span className="font-medium">{key}</span> :{" "}
                    {typeof value === "object" ? JSON.stringify(value) : String(value)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="space-y-1.5 pt-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Faire avancer le dossier
            </p>
            <div className="flex flex-wrap gap-2">
              {remainingNext.map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant="outline"
                  disabled={updatingStatus || currentStatusPending}
                  onClick={() => onUpdateStatus(status)}
                >
                  → {STATUS_LABELS[status]}
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Documents</CardTitle>
          <CardDescription>
            Validez ou refusez chaque pièce déposée par le client.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {detail.documents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun document déposé pour l&apos;instant.
            </p>
          ) : (
            detail.documents.map((document) => (
              <div
                key={document.id}
                className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">
                      {document.requirementName ?? document.name}
                    </span>
                    <DocumentBadge status={document.status} />
                    <AiCheckBadges
                      ocrStatus={document.ocrStatus}
                      verification={document.verification}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Déposé le{" "}
                    {new Date(document.createdAt).toLocaleString("fr-FR")} ·{" "}
                    {document.contentType} ·{" "}
                    <a
                      href={document.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 underline"
                    >
                      Voir
                    </a>
                  </p>
                  {document.verification &&
                    (document.verification.reasons?.length ?? 0) > 0 && (
                      <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                        {document.verification.reasons!.map((reason, index) => (
                          <li key={index}>{reason}</li>
                        ))}
                      </ul>
                    )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    disabled={
                      reviewingDocument || document.status === "VALIDATED"
                    }
                    onClick={() => onReview(document.id, "VALIDATED")}
                  >
                    Valider
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={
                      reviewingDocument || document.status === "REJECTED"
                    }
                    onClick={() => onReview(document.id, "REJECTED")}
                  >
                    Refuser
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <PaymentContractCard detail={detail} />

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Appels & transcriptions</CardTitle>
          <CardDescription>
            Consultez ce que l&apos;agent IA a dit au client.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {detail.calls.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun appel enregistré.</p>
          ) : (
            detail.calls.map((call) => (
              <div key={call.id} className="rounded-md border p-3">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {call.phoneNumber}
                    <Badge variant="outline">
                      {CALL_STATUS_LABELS[call.status] ?? call.status}
                    </Badge>
                    {call.quality ? (
                      <QualityBadge quality={call.quality} />
                    ) : null}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(call.createdAt).toLocaleString("fr-FR")}
                  </span>
                </div>
                {call.quality ? (
                  <QualityDetails quality={call.quality} />
                ) : null}
                {call.messages.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Aucune transcription disponible pour cet appel.
                  </p>
                ) : (
                  <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {call.messages.map((message) => (
                      <div
                        key={message.id}
                        className={`rounded px-2 py-1 text-xs ${
                          message.role === "AGENT"
                            ? "bg-primary/10 text-foreground"
                            : "bg-muted"
                        }`}
                      >
                        <span className="mr-1 font-semibold">
                          {message.role === "AGENT" ? "Agent :" : "Client :"}
                        </span>
                        {message.content}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <ConsistencyCard issues={detail.consistencyCheck?.issues ?? []} checkedCount={detail.consistencyCheck?.checkedCount ?? 0} />
      <FollowUpCard followUps={detail.followUps} />
      <CallSummaryCard calls={detail.calls} />

      <AuditTrailCard applicationId={detail.id} />
    </div>
  );
}

const AUDIT_LABELS: Record<AuditEntry["action"], string> = {
  PAYMENT_LINK_CREATED: "Lien de paiement créé",
  APPLICATION_PAID: "Paiement reçu",
  CONTRACT_UPLOADED: "Contrat téléversé",
  CONTRACT_SENT: "Contrat envoyé au client",
  APPLICATION_STATUS_CHANGED: "Statut du dossier mis à jour",
  DOCUMENT_REVIEWED: "Document vérifié",
};

function PaymentContractCard({ detail }: { detail: BrokerApplicationDetail }) {
  const queryClient = useQueryClient();
  const contractInputRef = useRef<HTMLInputElement | null>(null);

  const paymentLink = useMutation({
    mutationFn: () =>
      api.post<{
        paymentUrl: string;
        paymentRef: string;
        delivery?: { sms: string; email: string };
      }>(`/applications/${detail.id}/payment-link`),
    onSuccess: (result) => {
      if (result.delivery?.email === "sent") {
        toast.success("Lien de paiement envoyé au client par email.");
      } else if (result.delivery?.email === "failed") {
        toast.warning("Lien créé, mais l'email n'a pas pu partir. Transmettez-le manuellement.");
      } else {
        toast.warning("Lien créé — aucune adresse email, transmettez-le manuellement.");
      }
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
    onError: (error: Error) =>
      toast.error(
        error.message.includes("STRIPE_NOT_CONFIGURED")
          ? "Stripe n'est pas configuré sur le serveur (STRIPE_SECRET_KEY manquant)."
          : error.message,
      ),
  });

  const sendContract = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api"}/applications/${detail.id}/contract`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${getStoredTokens()?.accessToken ?? ""}` },
          body,
        },
      );
      if (!response.ok) {
        throw new Error(`Envoi impossible (${response.status})`);
      }
      return (await response.json()) as { emailDelivery: string };
    },
    onSuccess: (result) => {
      if (result.emailDelivery === "sent") {
        toast.success("Contrat envoyé au client par email.");
      } else {
        toast.warning("Contrat téléversé, mais l'email n'a pas pu partir (Resend non configuré ?).");
      }
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const paid = Boolean(detail.paidAt) || detail.status === "PAID" ||
    detail.status === "CONTRACT_SENT" || detail.status === "COMPLETED";

  const validated = detail.status === "VALIDATED";

  function handleSendContract() {
    const file = contractInputRef.current?.files?.[0];
    if (!file) {
      toast.error("Choisissez d'abord le PDF du contrat.");
      return;
    }
    sendContract.mutate(file);
    contractInputRef.current!.value = "";
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Paiement & contrat</CardTitle>
        <CardDescription>
          Clôturez le dossier : encaissez puis envoyez le contrat définitif.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {paid && detail.paidAt ? (
          <div className="flex items-center gap-2">
            <Badge variant="default">Payé</Badge>
            <span className="text-xs text-muted-foreground">
              le {new Date(detail.paidAt).toLocaleString("fr-FR")}
            </span>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            1. Paiement
          </p>
          <Button
            size="sm"
            disabled={paymentLink.isPending || paid || !validated}
            onClick={() => paymentLink.mutate()}
            title={
              !validated
                ? "Validez le dossier avant d'envoyer un lien de paiement."
                : undefined
            }
          >
            {paymentLink.isPending
              ? "Création..."
              : paid
                ? "Dossier déjà payé"
                : !validated
                  ? "Valider le dossier d'abord"
                  : "Envoyer le lien de paiement"}
          </Button>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            2. Contrat final (PDF)
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input ref={contractInputRef} type="file" accept=".pdf" className="w-full sm:w-auto" />
            <Button
              size="sm"
              disabled={sendContract.isPending}
              onClick={handleSendContract}
            >
              {sendContract.isPending ? "Envoi..." : "Envoyer le contrat"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

const ISSUE_SEVERITY_LABELS: Record<ConsistencyIssue["severity"], { label: string; className: string }> = {
  ERROR: { label: "Incohérence", className: "bg-red-100 text-red-800" },
  WARNING: { label: "Attention", className: "bg-amber-100 text-amber-800" },
  INFO: { label: "Info", className: "bg-sky-100 text-sky-800" },
};

const CHANNEL_LABELS: Record<FollowUpChannel, string> = {
  SMS: "SMS",
  EMAIL: "Email",
  CALL: "Appel IA",
};

function ConsistencyCard({
  issues,
  checkedCount,
}: {
  issues: ConsistencyIssue[];
  checkedCount: number;
}) {
  const errors = issues.filter((issue) => issue.severity === "ERROR").length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cohérence documentaire</CardTitle>
        <CardDescription>
          Rapprochement automatique des champs extraits (Sprint 7).
          {checkedCount > 0 ? ` ${checkedCount} document(s) analysé(s).` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {checkedCount === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune extraction disponible : le contrôle de cohérence démarre dès
            qu&apos;un document est lu par l&apos;IA.
          </p>
        ) : issues.length === 0 ? (
          <p className="text-sm font-medium text-emerald-600">
            Aucune incohérence détectée entre les pièces.
          </p>
        ) : (
          <ul className="space-y-2">
            {issues.map((issue, index) => (
              <li key={index} className="flex items-start gap-2 text-sm">
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${ISSUE_SEVERITY_LABELS[issue.severity].className}`}
                >
                  {ISSUE_SEVERITY_LABELS[issue.severity].label}
                </span>
                <span>{issue.message}</span>
              </li>
            ))}
          </ul>
        )}
        {errors > 0 && (
          <p className="text-xs text-muted-foreground">
            {errors} incohérence(s) bloquante(s) — vérifiez avant validation finale.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

const SENTIMENT_STYLES: Record<string, string> = {
  POSITIF: "text-emerald-600 dark:text-emerald-400",
  NEUTRE: "text-muted-foreground",
  NEGATIF: "text-destructive",
};

const SENTIMENT_LABELS: Record<string, string> = {
  POSITIF: "Sentiment positif",
  NEUTRE: "Sentiment neutre",
  NEGATIF: "Sentiment négatif",
};

function QualityBadge({ quality }: { quality: BrokerCallQuality }) {
  const tone =
    quality.score >= 70
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : quality.score >= 50
        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "bg-destructive/10 text-destructive";
  return (
    <span
      className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", tone)}
      title="Score qualité IA (respect du script)"
    >
      Qualité {quality.score}/100{quality.needsReview ? " · à revoir" : ""}
    </span>
  );
}

function QualityDetails({ quality }: { quality: BrokerCallQuality }) {
  return (
    <div className="mb-3 rounded-lg bg-muted/40 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <p className={cn("text-xs font-medium", SENTIMENT_STYLES[quality.sentiment])}>
          {SENTIMENT_LABELS[quality.sentiment] ?? quality.sentiment}
        </p>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
          <div
            className={cn(
              "h-full rounded-full",
              quality.score >= 70 ? "bg-emerald-500" : quality.score >= 50 ? "bg-amber-500" : "bg-destructive",
            )}
            style={{ width: `${quality.score}%` }}
          />
        </div>
        <span className="text-xs font-semibold tabular-nums">{quality.score}%</span>
      </div>
      <ul className="space-y-1">
        {quality.criteria.map((criterion) => (
          <li key={criterion.key} className="flex items-start gap-1.5 text-xs">
            <span className={cn("mt-0.5 shrink-0 font-bold", criterion.passed ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
              {criterion.passed ? "✓" : "✗"}
            </span>
            <span>
              <span className="font-medium">{criterion.label}</span>
              {criterion.reason ? (
                <span className="text-muted-foreground"> — {criterion.reason}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RowAvatar({ name }: { name: string | null }) {
  const parts = (name ?? "?").trim().split(/\s+/);
  const text = (parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "");
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/15 to-primary/5 text-[11px] font-semibold text-primary ring-1 ring-primary/10">
      {text.toUpperCase()}
    </span>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const label = score >= 70 ? "Chaud" : score >= 40 ? "Tiède" : "Froid";
  const variant = score >= 70 ? "destructive" : score >= 40 ? "default" : "outline";
  return (
    <Badge variant={variant} className="text-[11px]">
      {label} · {score}/100
    </Badge>
  );
}

function CallSummaryCard({ calls }: { calls: BrokerCall[] }) {
  const withSummaries = calls.filter((call) => call.summary);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Résumés d’appels (IA)</CardTitle>
        <CardDescription>
          Synthèse automatique en français générée après chaque appel terminé.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {withSummaries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucun résumé disponible pour le moment.
          </p>
        ) : (
          <div className="space-y-4">
            {withSummaries.map((call) => (
              <div key={call.id} className="rounded-md border p-3">
                <p className="mb-2 text-xs text-muted-foreground">
                  Appel du{" "}
                  {new Date(call.startedAt ?? call.createdAt).toLocaleString("fr-FR")}
                  {call.phoneNumber ? ` · ${call.phoneNumber}` : ""}
                </p>
                <pre className="whitespace-pre-wrap font-sans text-sm">
                  {call.summary}
                </pre>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function FollowUpCard({ followUps }: { followUps: Array<{ id: string; channel: FollowUpChannel; stage: number; message: string | null; createdAt: string }> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Relances automatiques</CardTitle>
        <CardDescription>
          Séquence J+1 SMS · J+2 email · J+4 appel IA tant que le dossier reste
          incomplet.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {followUps.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune relance envoyée.</p>
        ) : (
          <ul className="space-y-1.5">
            {followUps.map((followUp) => (
              <li key={followUp.id} className="text-sm">
                <span className="font-medium">
                  J+{followUp.stage} · {CHANNEL_LABELS[followUp.channel]}
                </span>{" "}
                <span className="text-muted-foreground">
                  — {new Date(followUp.createdAt).toLocaleString("fr-FR")}
                  {followUp.message ? ` (${followUp.message})` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function AuditTrailCard({ applicationId }: { applicationId: string }) {
  const { data: entries, isLoading } = useQuery({
    queryKey: ["applications", applicationId, "audit"],
    queryFn: () => api.get<AuditEntry[]>(`/applications/${applicationId}/audit`),
  });

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Historique d&apos;activité</CardTitle>
        <CardDescription>
          Journal d&apos;audit : paiements, contrats et décisions sur ce dossier.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : !entries || entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune activité enregistrée.</p>
        ) : (
          <ul className="space-y-2">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <span>{AUDIT_LABELS[entry.action] ?? entry.action}</span>
                <span className="text-xs text-muted-foreground">
                  {new Date(entry.createdAt).toLocaleString("fr-FR")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function InfoRow({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p>{value && value.length > 0 ? value : "—"}</p>
    </div>
  );
}

function DocumentBadge({ status }: { status: DocumentStatus }) {
  if (status === "VALIDATED") {
    return <Badge variant="default">Validé</Badge>;
  }
  if (status === "REJECTED") {
    return <Badge variant="destructive">Refusé</Badge>;
  }
  return <Badge variant="secondary">Reçu</Badge>;
}

const OCR_STATUS_LABELS: Record<string, string> = {
  PENDING: "IA : en attente",
  RUNNING: "IA : analyse…",
  DONE: "IA : analysé",
  FAILED: "IA : échec",
  SKIPPED: "IA : ignoré",
};

function AiCheckBadges({
  ocrStatus,
  verification,
}: {
  ocrStatus: OcrStatus;
  verification: DocumentVerification | null;
}) {
  return (
    <>
      {verification ? (
        verification.status === "PASSED" ? (
          <Badge variant="default" className="bg-emerald-600">
            IA : {verification.confidenceScore}%{" "}
            {verification.autoValidated ? "(pré-validé)" : ""}
          </Badge>
        ) : (
          <Badge
            variant={verification.status === "FAILED" ? "destructive" : "secondary"}
          >
            IA : {verification.confidenceScore}%{" "}
            {verification.status === "FAILED" ? "(échec)" : "(à vérifier)"}
          </Badge>
        )
      ) : (
        <Badge variant="outline">{OCR_STATUS_LABELS[ocrStatus] ?? ocrStatus}</Badge>
      )}
    </>
  );
}

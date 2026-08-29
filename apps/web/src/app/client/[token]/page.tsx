"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

interface Dossier {
  applicationId: string;
  status: string;
  insuranceType: string | null;
  organizationName: string;
  client: {
    firstName: string | null;
    lastName: string | null;
    email: string | null;
    phone: string | null;
  };
  formData: Record<string, unknown> | null;
  requiredDocuments: Array<{
    name: string;
    description: string | null;
    uploaded: boolean;
  }>;
  documents: Array<{
    id: string;
    name: string;
    contentType: string;
    url: string;
    requirementName: string | null;
    status: string;
    createdAt: string;
  }>;
  expiresAt: string;
}

const STATUS_LABELS: Record<string, string> = {
  IN_PROGRESS: "Dossier en cours",
  DOCUMENTS_PENDING: "Documents attendus",
  DOCUMENTS_RECEIVED: "Documents reçus",
  AWAITING_VALIDATION: "En cours de validation",
  VALIDATED: "Validé",
  PAID: "Payé",
  CONTRACT_SENT: "Contrat envoyé",
  COMPLETED: "Terminé",
};

export default function ClientDossierPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";

  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingInfo, setSavingInfo] = useState(false);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const getApiUrl = () =>
    typeof window !== "undefined"
      ? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api"
      : "http://localhost:3001/api";

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const data = await api.get<Dossier>(
          `/public/applications/${token}`,
          { auth: false },
        );
        if (cancelled) {
          return;
        }
        setDossier(data);
        setFirstName(data.client.firstName ?? "");
        setLastName(data.client.lastName ?? "");
        setEmail(data.client.email ?? "");
        setPhone(data.client.phone ?? "");
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError && err.message === "SECURE_LINK_EXPIRED"
              ? "Ce lien sécurisé a expiré. Contactez votre courtier pour en recevoir un nouveau."
              : "Ce lien sécurisé est invalide ou a été révoqué.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSaveInfo = useCallback(async () => {
    setSavingInfo(true);
    try {
      const updated = await api.patch<Dossier>(
        `/public/applications/${token}`,
        {
          firstName: firstName.trim() || undefined,
          lastName: lastName.trim() || undefined,
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
        },
        { auth: false },
      );
      setDossier(updated);
      toast.success("Vos informations ont bien été enregistrées.");
    } catch {
      toast.error("Impossible d'enregistrer vos informations. Réessayez.");
    } finally {
      setSavingInfo(false);
    }
  }, [token, firstName, lastName, email, phone]);

  const handleUpload = useCallback(
    async (requirementName: string) => {
      const input = fileInputs.current[requirementName];
      const file = input?.files?.[0];
      if (!file) {
        toast.error("Choisissez d'abord un fichier.");
        return;
      }
      setUploadingName(requirementName);
      try {
        const body = new FormData();
        body.append("file", file);
        body.append("requirementName", requirementName);
        const response = await fetch(
          `${getApiUrl()}/public/applications/${token}/documents`,
          { method: "POST", body },
        );
        if (!response.ok) {
          throw new Error(`Upload failed (${response.status})`);
        }
        toast.success(`${requirementName} : document envoyé.`);
        if (input) {
          input.value = "";
        }
        const updated = await api.get<Dossier>(
          `/public/applications/${token}`,
          { auth: false },
        );
        setDossier(updated);
      } catch {
        toast.error("Échec de l'envoi du document (10 Mo maximum).");
      } finally {
        setUploadingName(null);
      }
    },
    [token],
  );

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (error || !dossier) {
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>Lien invalide</CardTitle>
            <CardDescription>{error}</CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  const allUploaded =
    dossier.requiredDocuments.length > 0 &&
    dossier.requiredDocuments.every((r) => r.uploaded);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 py-10">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Votre dossier chez{" "}
          <span className="font-medium text-foreground">
            {dossier.organizationName}
          </span>
        </p>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Assurance {dossier.insuranceType ?? ""}
          </h1>
          <Badge variant="secondary">
            {STATUS_LABELS[dossier.status] ?? dossier.status}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Complétez votre dossier et déposez vos documents — aucun compte
          nécessaire. Lien valable jusqu&apos;au{" "}
          {new Date(dossier.expiresAt).toLocaleDateString("fr-FR")}.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Vos informations</CardTitle>
          <CardDescription>
            Vérifiez et complétez vos coordonnées.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="firstName">Prénom</Label>
              <Input
                id="firstName"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Jean"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Nom</Label>
              <Input
                id="lastName"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Dupont"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jean.dupont@email.fr"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Téléphone</Label>
              <Input
                id="phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+212 6 12 34 56 78"
              />
            </div>
          </div>
          <Button onClick={handleSaveInfo} disabled={savingInfo}>
            {savingInfo ? "Enregistrement..." : "Enregistrer mes informations"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Documents requis</CardTitle>
          <CardDescription>
            Formats acceptés : PDF ou image, 10 Mo maximum par fichier.
            {allUploaded
              ? " Tous les documents requis ont été reçus, merci !"
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {dossier.requiredDocuments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun document n&apos;est requis pour ce dossier.
            </p>
          ) : (
            dossier.requiredDocuments.map((requirement) => (
              <div
                key={requirement.name}
                className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">
                      {requirement.name}
                    </span>
                    {requirement.uploaded ? (
                      <Badge variant="default">Reçu</Badge>
                    ) : (
                      <Badge variant="outline">À fournir</Badge>
                    )}
                  </div>
                  {requirement.description ? (
                    <p className="text-xs text-muted-foreground">
                      {requirement.description}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    ref={(el) => {
                      fileInputs.current[requirement.name] = el;
                    }}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    className="w-full sm:w-auto"
                  />
                  <Button
                    size="sm"
                    disabled={uploadingName !== null}
                    onClick={() => handleUpload(requirement.name)}
                  >
                    {uploadingName === requirement.name
                      ? "Envoi..."
                      : "Envoyer"}
                  </Button>
                </div>
              </div>
            ))
          )}

          {dossier.documents.length > 0 ? (
            <div className="space-y-2 pt-2">
              <p className="text-sm font-medium">
                Documents déjà déposés ({dossier.documents.length})
              </p>
              <ul className="space-y-1">
                {dossier.documents.map((document) => (
                  <li
                    key={document.id}
                    className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                  >
                    <span>{document.requirementName ?? document.name}</span>
                    <Badge
                      variant={
                        document.status === "VALIDATED"
                          ? "default"
                          : document.status === "REJECTED"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {document.status === "VALIDATED"
                        ? "Validé"
                        : document.status === "REJECTED"
                          ? "Refusé"
                          : "Reçu"}
                    </Badge>
                    {document.url ? (
                      <a
                        href={document.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-600 underline"
                      >
                        Voir
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
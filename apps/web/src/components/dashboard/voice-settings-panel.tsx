"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { OrganizationVoiceSettings } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export function VoiceSettingsPanel() {
  const queryClient = useQueryClient();

  const { data: settings, isLoading } = useQuery({
    queryKey: ["organization", "me"],
    queryFn: () => api.get<OrganizationVoiceSettings>("/organizations/me"),
  });

  const save = useMutation({
    mutationFn: (body: { twilioNumber?: string; vapiAssistantId?: string }) =>
      api.patch<{ twilioNumber: string | null; vapiAssistantId: string | null }>(
        "/organizations/me/voice",
        body,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organization", "me"] });
      toast.success("Call number updated. New calls will use it.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  if (!settings) {
    return null;
  }

  return <SettingsForm settings={settings} save={save} />;
}

function SettingsForm({
  settings,
  save,
}: {
  settings: OrganizationVoiceSettings;
  save: {
    mutate: (body: { twilioNumber?: string; vapiAssistantId?: string }) => void;
    isPending: boolean;
  };
}) {
  const [twilioNumber, setTwilioNumber] = useState(settings.twilioNumber ?? "");
  const [vapiAssistantId, setVapiAssistantId] = useState(settings.vapiAssistantId ?? "");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate({
      twilioNumber: twilioNumber.trim() || undefined,
      vapiAssistantId: vapiAssistantId.trim() || undefined,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          AI call settings
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="caller-number">Vapi caller number ID</Label>
            <Input
              id="caller-number"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              value={twilioNumber}
              onChange={(e) => setTwilioNumber(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              The Vapi phone-number ID the AI agent calls your leads from. Get it in the Vapi
              dashboard (Phone Numbers → open your number → copy its ID). Not your raw mobile
              number.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="assistant-id">Vapi assistant ID (optional)</Label>
            <Input
              id="assistant-id"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              value={vapiAssistantId}
              onChange={(e) => setVapiAssistantId(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Leave empty to use the platform&apos;s default assistant.
            </p>
          </div>
          <div className="flex items-end sm:col-span-2">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving..." : "Save settings"}
            </Button>
          </div>
        </form>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Status:{" "}
          {settings.twilioNumber ? (
            <Badge variant="default">Number configured</Badge>
          ) : (
            <Badge variant="secondary">No number yet — calls will be skipped</Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
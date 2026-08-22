"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { VoiceSettingsPanel } from "@/components/dashboard/voice-settings-panel";
import { PageHeader } from "@/components/dashboard/page-header";
import { useAuth } from "@/lib/auth-context";

export default function SettingsPage() {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user?.role === "SUPER_ADMIN") {
      router.replace("/dashboard");
    }
  }, [user, router]);

  if (!user) {
    return null;
  }

  if (user.role === "SUPER_ADMIN") {
    return null;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Paramètres"
        description="Configurez le numéro depuis lequel l'agent IA appelle vos leads."
      />
      <VoiceSettingsPanel />
    </div>
  );
}
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { VoiceSettingsPanel } from "@/components/dashboard/voice-settings-panel";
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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure the number the AI agent calls your leads from.
        </p>
      </div>
      <VoiceSettingsPanel />
    </div>
  );
}
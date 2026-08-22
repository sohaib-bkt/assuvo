"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PricingPanel } from "@/components/dashboard/pricing-panel";
import { PageHeader } from "@/components/dashboard/page-header";
import { useAuth } from "@/lib/auth-context";

export default function PricingPage() {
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
        title="Grille tarifaire"
        description="Définissez les prix communiqués par l'agent IA lors des appels de qualification."
      />
      <PricingPanel />
    </div>
  );
}
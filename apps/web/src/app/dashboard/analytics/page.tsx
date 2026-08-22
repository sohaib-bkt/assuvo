"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AnalyticsPanel } from "@/components/dashboard/analytics-panel";
import { useAuth } from "@/lib/auth-context";

export default function AnalyticsPage() {
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (user?.role === "SUPER_ADMIN") {
      router.replace("/dashboard");
    }
  }, [user, router]);

  if (!user || user.role === "SUPER_ADMIN") {
    return null;
  }

  return <AnalyticsPanel />;
}

"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ApplicationsPanel } from "@/components/dashboard/applications-panel";
import { useAuth } from "@/lib/auth-context";

export default function ApplicationsPage() {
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

  return <ApplicationsPanel />;
}

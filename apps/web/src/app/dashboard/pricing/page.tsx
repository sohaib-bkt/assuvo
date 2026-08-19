"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PricingPanel } from "@/components/dashboard/pricing-panel";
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

  return <PricingPanel />;
}
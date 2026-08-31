"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { loginSchema } from "@assuvo/validation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-context";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Entrée invalide");
      return;
    }
    setSubmitting(true);
    try {
      await login(parsed.data.email, parsed.data.password);
      router.push("/dashboard");
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Échec de la connexion";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="mb-8 flex items-center gap-3 lg:hidden">
        <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary via-primary to-indigo-400 text-primary-foreground shadow-md shadow-primary/20">
          <ShieldCheck className="size-5" strokeWidth={2.2} />
        </span>
        <span className="text-base font-bold tracking-tight">Assuvo</span>
      </div>

      <Card className="card-shadow-lg border-border/50">
        <CardHeader>
          <CardTitle className="text-xl font-bold">Connexion</CardTitle>
          <CardDescription className="text-[13px]">
            Accédez à votre espace de gestion des leads et dossiers.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-[13px] font-medium">E-mail</Label>
              <Input
                id="email"
                type="email"
                placeholder="vous@exemple.com"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-10"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-[13px] font-medium">Mot de passe</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-10"
              />
            </div>
          </CardContent>
          <CardFooter className="flex flex-col gap-3">
            <Button type="submit" className="w-full h-10 font-semibold" disabled={submitting}>
              {submitting ? "Connexion…" : "Se connecter"}
            </Button>
            <p className="text-[13px] text-muted-foreground/70">
              Pas encore de compte ?{" "}
              <Link href="/register" className="font-semibold text-primary hover:underline underline-offset-2">
                Créer une organisation
              </Link>
            </p>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

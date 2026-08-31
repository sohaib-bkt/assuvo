import { Bot, FileCheck2, PhoneCall, ShieldCheck } from "lucide-react";

const features = [
  {
    icon: PhoneCall,
    title: "Appels IA sortants",
    text: "Chaque lead est rappelé automatiquement en moins d'une minute.",
  },
  {
    icon: FileCheck2,
    title: "Vérification documentaire",
    text: "OCR, contrôles croisés et pré-validation automatique des pièces.",
  },
  {
    icon: Bot,
    title: "Relances intelligentes",
    text: "SMS, e-mails et appels de suivi tant que le dossier reste incomplet.",
  },
];

export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="flex min-h-svh flex-1">
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-gradient-to-br from-[oklch(0.22_0.06_285)] via-[oklch(0.32_0.14_275)] to-[oklch(0.42_0.18_265)] p-10 text-white lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.2),transparent_40%),radial-gradient(circle_at_15%_80%,rgba(139,92,246,0.4),transparent_45%),radial-gradient(circle_at_50%_50%,rgba(99,102,241,0.15),transparent_60%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.03] [background-image:url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+PHBhdHRlcm4gaWQ9ImciIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PGNpcmNsZSBjeD0iMjAiIGN5PSIyMCIgcj0iMS41IiBmaWxsPSJ3aGl0ZSIvPjwvcGF0dGVybj48L2RlZnM+PHJlY3QgZmlsbD0idXJsKCNnKSIgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIvPjwvc3ZnPg==')]"
        />
        <div className="relative flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
            <ShieldCheck className="size-5" strokeWidth={2.2} />
          </span>
          <div className="leading-tight">
            <p className="text-base font-bold tracking-tight">Assuvo</p>
            <p className="text-xs font-medium text-white/60">CRM assurance augmenté par l'IA</p>
          </div>
        </div>

        <div className="relative max-w-md space-y-10">
          <h2 className="text-[28px] font-bold leading-[1.15] tracking-tight text-balance">
            Qualifiez, onboardez et faites signer vos clients — sans décrocher le
            téléphone.
          </h2>
          <ul className="space-y-6">
            {features.map((feature) => (
              <li key={feature.title} className="flex gap-4">
                <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/8 ring-1 ring-white/10 backdrop-blur-sm">
                  <feature.icon className="size-5" strokeWidth={1.8} />
                </span>
                <div>
                  <p className="text-sm font-semibold">{feature.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-white/60">{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs font-medium text-white/40">
          © {new Date().getFullYear()} Assuvo — Plateforme de courtage augmentée
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-background p-6">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}

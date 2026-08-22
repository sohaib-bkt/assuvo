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
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-950 via-primary to-indigo-700 p-10 text-white lg:flex">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(circle_at_75%_20%,rgba(255,255,255,0.25),transparent_45%),radial-gradient(circle_at_20%_85%,rgba(129,140,248,0.5),transparent_50%)]"
        />
        <div className="relative flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25 backdrop-blur">
            <ShieldCheck className="size-5" strokeWidth={2.2} />
          </span>
          <div className="leading-tight">
            <p className="text-base font-semibold tracking-tight">Assuvo</p>
            <p className="text-xs text-white/70">CRM assurance augmenté par l’IA</p>
          </div>
        </div>

        <div className="relative max-w-md space-y-8">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Qualifiez, onboardez et faites signer vos clients — sans décrocher le
            téléphone.
          </h2>
          <ul className="space-y-5">
            {features.map((feature) => (
              <li key={feature.title} className="flex gap-3.5">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/12 ring-1 ring-white/20">
                  <feature.icon className="size-4.5" strokeWidth={2} />
                </span>
                <div>
                  <p className="text-sm font-medium">{feature.title}</p>
                  <p className="text-sm text-white/70">{feature.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/60">
          © {new Date().getFullYear()} Assuvo — Plateforme de courtage augmentée
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-background p-6">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}

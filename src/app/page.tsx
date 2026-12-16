import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, Check, FileCheck2, Wallet } from "lucide-react";
import { Logo } from "@/components/logo";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const MODULES = [
  {
    icon: FileCheck2,
    title: "Facturation conforme",
    points: [
      "Devis → facture → avoir, numérotation continue",
      "TVA 19 / 13 / 7 %, FODEC, timbre fiscal",
      "Retenue à la source et retenue TVA (secteur public)",
      "Montant en lettres, QR code, impression A4",
    ],
  },
  {
    icon: Wallet,
    title: "Paie tunisienne 2026",
    points: [
      "CNSS 9,68 % / 17,07 %, accident du travail, TFP, FOPROLOS",
      "IRPP barème 8 tranches (LF 2025), CSS 0,5 % (1 % en 2027)",
      "Déductions familiales, heures sup, absences, avances",
      "Bulletins, déclaration CNSS trimestrielle, état IRPP",
    ],
  },
  {
    icon: Briefcase,
    title: "Projets & rentabilité",
    points: [
      "Cycle de vie, WBS, équipe et taux horaires",
      "Budget prévisionnel vs réel, valeur acquise (CPI/SPI)",
      "Temps, frais, workflow d'approbation",
      "Facturation en régie ou au forfait (jalons), marge",
    ],
  },
];

export default async function Home() {
  if (await getSession()) redirect("/dashboard");
  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-950 via-brand-900 to-brand-800 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Logo light />
        <div className="flex gap-2">
          <Link href="/login" className="btn text-white hover:bg-white/10">
            Connexion
          </Link>
          <Link href="/register" className="btn bg-accent-400 text-brand-950 hover:bg-accent-500">
            Créer mon espace
          </Link>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-10 text-center">
        <p className="mb-4 inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-100">
          Conforme Loi de finances 2026 · 100 % en dinars tunisiens (millimes)
        </p>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          L&apos;ERP tunisien qui réunit <span className="text-accent-400">facturation</span>,{" "}
          <span className="text-accent-400">paie</span> et <span className="text-accent-400">projets</span>.
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-brand-100/90">
          Pilotez vos ventes, vos salaires et la rentabilité de vos projets dans un seul outil, avec les règles fiscales et
          sociales tunisiennes intégrées.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/register" className="btn bg-accent-400 px-5 py-2.5 text-base text-brand-950 hover:bg-accent-500">
            Démarrer gratuitement
          </Link>
          <Link href="/login?demo=1" className="btn border border-white/30 px-5 py-2.5 text-base text-white hover:bg-white/10">
            Essayer la démo
          </Link>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-5 px-6 pb-20 md:grid-cols-3">
        {MODULES.map((m) => (
          <div key={m.title} className="rounded-2xl bg-white p-6 text-slate-800 shadow-xl">
            <m.icon className="mb-3 text-brand-600" />
            <h2 className="mb-3 text-lg font-semibold">{m.title}</h2>
            <ul className="space-y-2 text-sm">
              {m.points.map((p) => (
                <li key={p} className="flex gap-2">
                  <Check size={16} className="mt-0.5 shrink-0 text-brand-600" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <footer className="border-t border-white/10 py-6 text-center text-xs text-brand-200/70">
        Mizan ERP — projet open source. Les taux légaux sont paramétrables ; vérifiez-les auprès de votre expert-comptable.
      </footer>
    </div>
  );
}

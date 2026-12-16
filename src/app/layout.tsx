import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Mizan ERP — Facturation, Paie & Projets pour la Tunisie", template: "%s · Mizan ERP" },
  description:
    "ERP SaaS tunisien : facturation conforme (TVA, FODEC, timbre, retenue à la source), paie (CNSS, IRPP, CSS 2026) et gestion de projets (budget, temps, rentabilité).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}

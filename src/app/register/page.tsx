import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { registerAction } from "@/app/actions/auth";
import { getSession } from "@/lib/session";
import { AuthShell } from "@/components/auth-shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "Créer un compte" };

export default async function RegisterPage() {
  if (await getSession()) redirect("/dashboard");
  return (
    <AuthShell title="Créer l'espace de votre société">
      <ActionForm action={registerAction} className="space-y-4">
        <label className="block">
          <span className="label">Raison sociale *</span>
          <input name="orgName" required className="input" placeholder="Ma Société SARL" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Matricule fiscal</span>
            <input name="taxId" className="input" placeholder="1234567/A/M/000" />
          </label>
          <label className="block">
            <span className="label">Ville</span>
            <input name="city" className="input" placeholder="Tunis" />
          </label>
        </div>
        <label className="block">
          <span className="label">Votre nom *</span>
          <input name="name" required className="input" />
        </label>
        <label className="block">
          <span className="label">E-mail *</span>
          <input name="email" type="email" required className="input" autoComplete="email" />
        </label>
        <label className="block">
          <span className="label">Mot de passe * (8 caractères min.)</span>
          <input name="password" type="password" required minLength={8} className="input" autoComplete="new-password" />
        </label>
        <SubmitButton className="btn-primary w-full">Créer mon espace</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-slate-500">
        Déjà inscrit ?{" "}
        <Link href="/login" className="font-medium text-brand-700 hover:underline">
          Se connecter
        </Link>
      </p>
    </AuthShell>
  );
}

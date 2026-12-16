import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { demoLoginAction, loginAction } from "@/app/actions/auth";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  if (await getSession()) redirect("/dashboard");
  const { demo } = await searchParams;
  return (
    <AuthShell title="Connexion à votre espace">
      <ActionForm action={loginAction} className="space-y-4">
        <label className="block">
          <span className="label">E-mail</span>
          <input name="email" type="email" required className="input" autoComplete="email" defaultValue={demo ? "demo@mizan.tn" : ""} />
        </label>
        <label className="block">
          <span className="label">Mot de passe</span>
          <input name="password" type="password" required className="input" autoComplete="current-password" defaultValue={demo ? "Demo2026!" : ""} />
        </label>
        <SubmitButton className="btn-primary w-full">Se connecter</SubmitButton>
      </ActionForm>
      <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" /> ou <span className="h-px flex-1 bg-slate-200" />
      </div>
      <ActionForm action={demoLoginAction}>
        <SubmitButton className="btn-secondary w-full">Explorer le compte de démonstration</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-slate-500">
        Pas encore de compte ?{" "}
        <Link href="/register" className="font-medium text-brand-700 hover:underline">
          Créer mon espace société
        </Link>
      </p>
    </AuthShell>
  );
}

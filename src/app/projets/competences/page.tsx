import { listSkills, listResources } from "@/server/resources";
import { pageCtx } from "@/lib/page";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Compétences" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [skills, res] = await Promise.all([listSkills(db, s), listResources(db, s)]);
  return (
    <>
      <PageHeader title="Compétences" subtitle="Référentiel de compétences (niveau 1 à 5 par ressource) utilisé pour la recherche de ressources" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card padded={false} className="xl:col-span-2">
          {skills.length === 0 ? <Empty>Aucune compétence.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Compétence</th><th>Catégorie</th><th>Ressources</th></tr></thead>
              <tbody>{skills.map((k) => (
                <tr key={k.id}><td className="font-medium">{k.name}</td><td>{k.category ?? "—"}</td><td><div className="flex flex-wrap gap-1">{res.filter((r) => r.skills.some((x) => x.id === k.id)).map((r) => <Badge key={r.id} tone="blue">{r.firstName} {r.lastName[0]}. · {r.skills.find((x) => x.id === k.id)!.level}/5</Badge>)}</div></td></tr>
              ))}</tbody>
            </table>
          )}
        </Card>
        <Card title="Nouvelle compétence">
          <ActionForm action={projetsAction} hidden={{ op: "skill.create" }} resetOnSuccess className="space-y-3">
            <Field label="Nom *"><input name="name" required className="input" placeholder="Business Central — AL" /></Field>
            <Field label="Catégorie"><input name="category" className="input" placeholder="Technique, Fonctionnel…" /></Field>
            <SubmitButton>Créer</SubmitButton>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}

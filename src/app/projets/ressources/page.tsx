import { listResources, listSkills } from "@/server/resources";
import { listRoles } from "@/server/pricing";
import { pageCtx } from "@/lib/page";
import { formatTND } from "@/lib/money";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { projetsAction } from "@/app/actions/projets";

export const metadata = { title: "Ressources" };

export default async function Page() {
  const { s, db } = await pageCtx();
  const [res, roles, skills] = await Promise.all([listResources(db, s), listRoles(db, s), listSkills(db, s)]);
  return (
    <>
      <PageHeader title="Ressources" subtitle="Les salariés actifs de l'application Paie, avec leur rôle, capacité, compétences et coût horaire (synchronisé depuis la paie validée)" />
      <Card padded={false}>
        {res.length === 0 ? <Empty>Aucune ressource.</Empty> : (
          <table className="data-table">
            <thead><tr><th>Ressource</th><th>Rôle</th><th className="num">Capacité / jour</th><th className="num">Coût / h</th><th>Compétences</th><th className="w-[28rem]">Mettre à jour</th></tr></thead>
            <tbody>{res.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.lastName} {r.firstName}<span className="block text-xs text-slate-500">{r.position ?? ""}</span></td>
                <td>{r.roleName ?? "—"}</td>
                <td className="num">{r.capacityHours} h</td>
                <td className="num">{formatTND(r.costRate, false)}</td>
                <td><div className="flex flex-wrap gap-1">{r.skills.map((k) => <Badge key={k.id} tone="blue">{k.name} {"★".repeat(k.level)}</Badge>)}</div></td>
                <td>
                  <ActionForm action={projetsAction} hidden={{ op: "resource.update", employeeId: r.id }} className="flex flex-wrap items-center gap-1" inlineMessages>
                    <select name="roleId" defaultValue={r.roleId ?? ""} className="input w-32 py-1 text-xs" aria-label="Rôle"><option value="">— rôle —</option>{roles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                    <input name="capacityHours" type="number" step="0.5" min="1" max="12" defaultValue={r.capacityHours} className="input w-16 py-1 text-xs" aria-label="Capacité" />
                    <select name="skillId" className="input w-32 py-1 text-xs" aria-label="Compétence"><option value="">+ compétence</option>{skills.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
                    <select name="level" defaultValue="3" className="input w-14 py-1 text-xs" aria-label="Niveau">{[1, 2, 3, 4, 5].map((l) => <option key={l}>{l}</option>)}</select>
                    <SubmitButton className="btn-secondary py-1 text-xs">OK</SubmitButton>
                  </ActionForm>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}

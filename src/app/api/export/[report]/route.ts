import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDashboard } from "@/server/dashboard";
import { annualTaxReport, cnssQuarterlyDeclaration, getPayrollRun } from "@/server/payroll";
import { bankTransfers, cnssFile, employeesExport, employerDeclarationFiles, payrollJournal } from "@/server/payroll-reports";
import { listDocuments, salesJournal } from "@/server/sales";
import { getProject, listProjects } from "@/server/projects";
import { AppError, today } from "@/server/core";
import { TYPE_LABEL } from "@/lib/labels";

export const dynamic = "force-dynamic";

type Cell = string | number | boolean | null | undefined;

/** CSV compatible Excel FR / Power BI : séparateur « ; », décimales « , », BOM UTF-8. */
function csv(rows: Cell[][], filename: string) {
  const cell = (v: Cell) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "boolean") return v ? "Oui" : "Non";
    if (typeof v === "number") return v.toFixed(3).replace(".", ",");
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  return new Response(body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
  });
}

/** Fichier texte à largeur fixe (télédéclarations DGI / CNSS). */
function txt(content: string, filename: string) {
  return new Response(content, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"` },
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ report: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non authentifié", { status: 401 });
  const db = await getDb();
  const url = new URL(req.url);
  const { report } = await params;
  const year = Number(url.searchParams.get("year")) || new Date().getFullYear();
  const q = Number(url.searchParams.get("q")) || 1;
  const runId = url.searchParams.get("run") ?? "";
  try {
    switch (report) {
      case "dashboard": {
        const d = await getDashboard(db, s, year, today());
        return csv([["Mois", "CA HT", "Encaissements", "Coût salarial"], ...d.monthly.map((m) => [`${m.label} ${year}`, m.revenue, m.cash, m.payroll])], `mizan-indicateurs-${year}.csv`);
      }
      case "factures": {
        const rows = await listDocuments(db, s, "invoice");
        return csv(
          [["Numéro", "Date", "Échéance", "Client", "Statut", "Total HT", "Total TTC", "Net à payer", "Encaissé"], ...rows.map((r) => [r.number, r.issueDate, r.dueDate, r.customerName, r.status, r.totalHT, r.totalTTC, r.netToPay, r.paidAmount])],
          "mizan-factures.csv",
        );
      }
      case "journal-vente": {
        const from = url.searchParams.get("from") || `${year}-01-01`;
        const to = url.searchParams.get("to") || `${year}-12-31`;
        const j = await salesJournal(db, s, from, to);
        return csv(
          [
            ["Date", "Numéro", "Type", "Client", "Matricule fiscal", "Total HT", "FODEC", "TVA 19 %", "TVA 13 %", "TVA 7 %", "Total TVA", "Timbre", "Total TTC", "Retenue à la source"],
            ...j.lines.map((l) => [l.date, l.number, TYPE_LABEL[l.type], l.customerName, l.customerTaxId, l.totalHT, l.fodec, l.vat19, l.vat13, l.vat7, l.totalVat, l.stamp, l.totalTTC, l.withholding]),
            ["", "", "", "TOTAL", "", j.totals.totalHT, j.totals.fodec, j.totals.vat19, j.totals.vat13, j.totals.vat7, j.totals.totalVat, j.totals.stamp, j.totals.totalTTC, j.totals.withholding],
          ],
          `journal-vente-${from}-${to}.csv`,
        );
      }
      case "journal-paie": {
        const j = await payrollJournal(db, s, runId);
        const keys = ["base", "absence", "overtime", "items", "gross", "cnss", "taxable", "irpp", "css", "advance", "net", "employerCnss", "employerOther", "cost"] as const;
        return csv(
          [["Matricule", "Salarié", "Base", "Absences", "Heures sup.", "Primes", "Brut", "CNSS", "Imposable", "IRPP", "CSS", "Avances/retenues", "Net", "CNSS patronale", "AT/TFP/FOPROLOS", "Coût employeur"],
            ...j.lines.map((l) => [l.matricule, l.name, ...keys.map((k) => l[k])]),
            ["", "TOTAL", ...keys.map((k) => j.totals[k])]],
          `journal-paie-${j.run.year}-${String(j.run.month).padStart(2, "0")}.csv`,
        );
      }
      case "cnss": {
        if (url.searchParams.get("format") === "csv") {
          const d = await cnssQuarterlyDeclaration(db, s, year, q);
          return csv(
            [["Matricule", "Nom et prénom", "N° CNSS", "CIN", "Mois 1", "Mois 2", "Mois 3", "Total salaires", "Cotisation salariale", "Cotisation patronale"], ...d.lines.map((l) => [l.matricule, l.name, l.cnssNumber, l.cin, ...l.months, l.total, l.employee, l.employer])],
            `cnss-T${q}-${year}.csv`,
          );
        }
        const f = await cnssFile(db, s, year, q);
        return txt(f.content, f.filename);
      }
      case "annexe": {
        const f = await employerDeclarationFiles(db, s, year);
        return txt(f.annex.content, f.annex.filename);
      }
      case "decemp": {
        const f = await employerDeclarationFiles(db, s, year);
        return txt(f.recap.content, f.recap.filename);
      }
      case "irpp": {
        const d = await annualTaxReport(db, s, year);
        return csv([["Matricule", "Salarié", "Mois", "Brut", "CNSS", "Imposable", "IRPP", "CSS", "Net"], ...d.lines.map((l) => [l.matricule, l.name, l.months, l.gross, l.cnss, l.taxable, l.irpp, l.css, l.net])], `etat-irpp-${year}.csv`);
      }
      case "virements": {
        const t = await bankTransfers(db, s, runId);
        const { run } = await getPayrollRun(db, s, runId);
        return csv(
          [["Matricule", "Bénéficiaire", "RIB", "Montant", "Motif"], ...t.lines.map((x) => [x.matricule, x.name, x.rib, x.amount, `Salaire ${String(run.month).padStart(2, "0")}/${run.year}`])],
          `virements-${run.year}-${String(run.month).padStart(2, "0")}.csv`,
        );
      }
      case "salaries": {
        const active = url.searchParams.get("active") === "1";
        const list = (await employeesExport(db, s)).filter((e) => !active || e.active);
        return csv(
          [
            ["Matricule", "Nom", "Prénom", "CIN", "N° CNSS", "E-mail", "Poste", "Département", "Contrat", "Embauche", "Fin de contrat", "Salaire de base", "Régime (h)", "Chef de famille", "Enfants", "Étudiants", "Handicapés", "Parents à charge", "Mode de paiement", "RIB", "Actif"],
            ...list.map((e) => [e.matricule, e.lastName, e.firstName, e.cin, e.cnssNumber, e.email, e.position, e.department, e.contractType, e.hireDate, e.endDate, e.baseSalary, e.weeklyHours, e.headOfFamily, e.children, e.studentChildren, e.disabledChildren, e.dependentParents, e.paymentMode, e.bankRib, e.active]),
          ],
          "salaries.csv",
        );
      }
      case "rentabilite": {
        const projs = await listProjects(db, s);
        const rows: Cell[][] = [["Code", "Projet", "Client", "Statut", "Facturation", "Budget coût", "Coût réel", "Revenu reconnu", "Facturé", "Non facturé", "Marge", "Marge %", "Avancement %", "CPI", "SPI", "EAC", "Santé"]];
        for (const p of projs) {
          const d = await getProject(db, s, p.project.id);
          const f = d.financials;
          rows.push([p.project.code, p.project.name, p.customerName, p.project.status, p.project.billingMethod, f.budgetCost, f.actualCost, f.recognizedRevenue, d.actuals.billed, d.actuals.unbilled, f.grossMargin, f.marginPct, f.progressPct, f.cpi, f.spi, f.estimateAtCompletion, f.health]);
        }
        return csv(rows, "rentabilite-projets.csv");
      }
      default:
        return new Response("Rapport inconnu", { status: 404 });
    }
  } catch (e) {
    if (e instanceof AppError) return new Response(e.message, { status: e.code === "NOT_FOUND" ? 404 : 400 });
    if (e instanceof Error) return new Response(e.message, { status: 400 });
    throw e;
  }
}

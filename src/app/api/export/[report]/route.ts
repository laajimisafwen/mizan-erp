import { getDb } from "@/db";
import { getSession } from "@/lib/session";
import { getDashboard } from "@/server/dashboard";
import { annualTaxReport, cnssQuarterlyDeclaration, getPayrollRun } from "@/server/payroll";
import { listDocuments } from "@/server/sales";
import { AppError, today } from "@/server/core";

export const dynamic = "force-dynamic";

/** CSV compatible Excel FR / Power BI : séparateur « ; », décimales « , », BOM UTF-8. */
function csv(rows: (string | number | null | undefined)[][], filename: string) {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return v.toFixed(3).replace(".", ",");
    const s = String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ report: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Non authentifié", { status: 401 });
  const db = await getDb();
  const url = new URL(req.url);
  const { report } = await params;
  const year = Number(url.searchParams.get("year")) || new Date().getFullYear();
  try {
    switch (report) {
      case "dashboard": {
        const d = await getDashboard(db, s, year, today());
        return csv(
          [["Mois", "CA HT", "Encaissements", "Coût salarial"], ...d.monthly.map((m) => [`${m.label} ${year}`, m.revenue, m.cash, m.payroll])],
          `mizan-indicateurs-${year}.csv`,
        );
      }
      case "factures": {
        const rows = await listDocuments(db, s, "invoice");
        return csv(
          [["Numéro", "Date", "Échéance", "Client", "Statut", "Total HT", "Total TTC", "Net à payer", "Encaissé"],
            ...rows.map((r) => [r.number, r.issueDate, r.dueDate, r.customerName, r.status, r.totalHT, r.totalTTC, r.netToPay, r.paidAmount])],
          `mizan-factures.csv`,
        );
      }
      case "cnss": {
        const q = Number(url.searchParams.get("q")) || 1;
        const d = await cnssQuarterlyDeclaration(db, s, year, q);
        return csv(
          [["Matricule", "Nom et prénom", "N° CNSS", "CIN", "Mois 1", "Mois 2", "Mois 3", "Total salaires", "Cotisation salariale", "Cotisation patronale"],
            ...d.lines.map((l) => [l.matricule, l.name, l.cnssNumber, l.cin, ...l.months, l.total, l.employee, l.employer])],
          `cnss-T${q}-${year}.csv`,
        );
      }
      case "irpp": {
        const d = await annualTaxReport(db, s, year);
        return csv(
          [["Matricule", "Salarié", "Mois", "Brut", "CNSS", "Imposable", "IRPP", "CSS", "Net"],
            ...d.lines.map((l) => [l.matricule, l.name, l.months, l.gross, l.cnss, l.taxable, l.irpp, l.css, l.net])],
          `etat-irpp-${year}.csv`,
        );
      }
      case "virements": {
        const runId = url.searchParams.get("run") ?? "";
        const { run, slips } = await getPayrollRun(db, s, runId);
        return csv(
          [["Matricule", "Bénéficiaire", "RIB", "Montant", "Motif"],
            ...slips.map((x) => [x.matricule, `${x.lastName} ${x.firstName}`, x.bankRib, x.slip.netSalary, `Salaire ${String(run.month).padStart(2, "0")}/${run.year}`])],
          `virements-${run.year}-${String(run.month).padStart(2, "0")}.csv`,
        );
      }
      default:
        return new Response("Rapport inconnu", { status: 404 });
    }
  } catch (e) {
    if (e instanceof AppError) return new Response(e.message, { status: e.code === "NOT_FOUND" ? 404 : 403 });
    throw e;
  }
}

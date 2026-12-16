import "server-only";
import type { DB } from "@/db";
import type { Ctx } from "@/server/core";
import { listCustomers, listProducts } from "@/server/catalog";
import { listProjects } from "@/server/projects";
import { getOrganization } from "@/server/accounts";

export async function editorData(db: DB, ctx: Ctx) {
  const [customers, products, projects, org] = await Promise.all([
    listCustomers(db, ctx),
    listProducts(db, ctx, true),
    listProjects(db, ctx),
    getOrganization(db, ctx),
  ]);
  return {
    customers: customers
      .filter((c) => c.active)
      .map((c) => ({ id: c.id, name: c.name, code: c.code, vatExempt: c.vatExempt, withholdingRate: c.withholdingRate, vatWithholdingRate: c.vatWithholdingRate })),
    products: products.map((p) => ({ id: p.id, name: p.name, reference: p.reference, unit: p.unit, unitPrice: p.unitPrice, vatRate: p.vatRate, fodec: p.fodec })),
    projects: projects
      .filter((p) => !["closed", "cancelled"].includes(p.project.status))
      .map((p) => ({ id: p.project.id, name: p.project.name, code: p.project.code })),
    org: { stampDuty: org.stampDuty, fodecRate: org.fodecRate, withholdingThreshold: org.withholdingThreshold },
  };
}

import { expect, test } from "@playwright/test";
import { NAV } from "../../src/lib/nav";
import { expectNoError, loginDemo } from "./helpers";

test("page d'accueil publique", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Paie tunisienne 2026")).toBeVisible();
});

test("une page protégée redirige vers la connexion", async ({ page }) => {
  for (const url of ["/apps", "/facture", "/paie/calcul", "/projets/projets"]) {
    await page.goto(url);
    await expect(page).toHaveURL(/\/login/);
  }
});

test("mauvais mot de passe refusé", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("demo@mizan.tn");
  await page.getByLabel("Mot de passe").fill("faux-mot-de-passe");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("incorrect");
});

test("lanceur : choix entre les 3 applications, alertes et synchronisation", async ({ page }) => {
  await loginDemo(page);
  for (const name of ["Mizan Facture", "Mizan Paie", "Mizan Projets"]) await expect(page.locator("main")).toContainText(name);
  await page.getByRole("link", { name: /Mizan Paie/ }).first().click();
  await expect(page).toHaveURL(/\/paie$/);
  await expect(page.locator("main")).toContainText("Masse salariale brute");
  await page.goto("/synchronisation");
  await expectNoError(page);
  await expect(page.locator("main")).toContainText("Liens de synchronisation");
  await page.goto("/alertes");
  await expectNoError(page);
});

for (const app of ["facture", "paie", "projets"] as const) {
  test(`application ${app} : toutes les pages du menu s'affichent sans erreur`, async ({ page }) => {
    test.setTimeout(240_000);
    await loginDemo(page);
    const hrefs = [...new Set(NAV[app].flatMap((s) => s.items.map((i) => i.href)))];
    for (const href of hrefs) {
      const res = await page.goto(href);
      expect(res?.status(), href).toBeLessThan(400);
      await expectNoError(page);
      await expect(page.getByRole("heading", { level: 1 }), href).toBeVisible();
    }
  });
}

test("pages de détail (documents, salariés, projets, devis projet) et impressions", async ({ page }) => {
  test.setTimeout(240_000);
  await loginDemo(page);
  const visitFirst = async (list: string, link: RegExp) => {
    await page.goto(list);
    await page.locator("main").getByRole("link", { name: link }).first().click();
    await expectNoError(page);
    return page.url();
  };
  await visitFirst("/facture/factures", /FA-2026-/);
  await expect(page.getByTestId("doc-totals")).toBeVisible();
  const printUrl = page.url().replace("/facture/document/", "/imprimer/document/");
  await page.goto(printUrl);
  await expectNoError(page);
  await expect(page.locator("body")).toContainText("Arrêtée la présente facture");

  await visitFirst("/facture/entrees", /BE-2026-/);
  await expect(page.locator("main")).toContainText("Fournisseur");
  await visitFirst("/facture/produits", /Serveur rack/);
  await expect(page.locator("main")).toContainText("Mouvements de stock");
  await visitFirst("/facture/clients", /Jasmin Retail/);
  await visitFirst("/facture/inventaires", /INV-2026-/);
  await page.goto("/facture/certificats");
  await page.getByRole("link", { name: "Imprimer" }).first().click();
  await expectNoError(page);

  await visitFirst("/paie/salaries", /Ben Ali/);
  await expect(page.locator("main")).toContainText("Net mensuel estimé");
  await visitFirst("/paie/calcul", /Décembre 2026/);
  await expect(page.locator("main")).toContainText("congé sans solde");
  const bulletin = await page.getByRole("link", { name: "Bulletin" }).first().getAttribute("href");
  await page.goto(bulletin!);
  await expect(page.locator("body")).toContainText("Bulletin de paie");

  const projectUrl = await visitFirst("/projets/projets", /Déploiement Business Central/);
  for (const tab of ["planification", "budget", "equipe", "temps", "depenses", "facturation", "reels"]) {
    await page.goto(`${projectUrl.split("?")[0]}?tab=${tab}`);
    await expectNoError(page);
  }
  await visitFirst("/projets/devis", /Connecteur Shopify/);
  await expect(page.locator("main")).toContainText("Gagné");
});

test("exports et fichiers de télédéclaration", async ({ page }) => {
  await loginDemo(page);
  const get = async (url: string) => {
    const res = await page.request.get(url);
    expect(res.status(), url).toBe(200);
    return res.text();
  };
  expect(await get("/api/export/journal-vente?year=2026")).toContain("Total HT");
  expect(await get("/api/export/salaries")).toContain("Matricule");
  expect(await get("/api/export/rentabilite")).toContain("CPI");
  expect((await get("/api/export/annexe?year=2026")).split("\r\n")[0]).toHaveLength(399);
  expect((await get("/api/export/decemp?year=2026")).split("\r\n")[0]).toHaveLength(38);
  expect((await get("/api/export/cnss?year=2026&q=3")).length).toBeGreaterThan(0);
});

test("santé de l'application", async ({ request }) => {
  const res = await request.get("/api/health");
  expect((await res.json()).status).toBe("ok");
});

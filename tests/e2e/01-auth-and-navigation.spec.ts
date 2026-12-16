import { expect, test } from "@playwright/test";
import { expectNoError, loginDemo } from "./helpers";

test("page d'accueil publique", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ERP tunisien");
  await expect(page.getByText("Paie tunisienne 2026")).toBeVisible();
});

test("une page protégée redirige vers la connexion", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("mauvais mot de passe refusé", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("demo@mizan.tn");
  await page.getByLabel("Mot de passe").fill("faux-mot-de-passe");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("incorrect");
});

test("connexion démo et parcours de toutes les pages", async ({ page }) => {
  await loginDemo(page);
  await expect(page.getByText("Chiffre d'affaires HT")).toBeVisible();
  const pages: [string, string | RegExp][] = [
    ["/ventes/clients", "Jasmin Retail SARL"],
    ["/ventes/articles", "Journée de conseil Business Central"],
    ["/ventes/devis", "DV-2026-00001"],
    ["/ventes/factures", "FA-2026-00001"],
    ["/ventes/avoirs", "AV-2026-00001"],
    ["/paie/salaries", "Ben Ali"],
    ["/paie/periodes", "Décembre 2026"],
    ["/paie/declarations", "Déclaration trimestrielle"],
    ["/paie/simulateur", "Simulateur brut ↔ net"],
    ["/projets", "Déploiement Business Central"],
    ["/temps", "Temps à approuver"],
    ["/parametres", "Démo Administrateur"],
  ];
  for (const [url, text] of pages) {
    await page.goto(url);
    await expectNoError(page);
    await expect(page.locator("main")).toContainText(text);
  }
  // Détails
  await page.goto("/projets");
  await page.getByRole("link", { name: /Déploiement Business Central/ }).click();
  await expect(page.getByText("Valeur acquise (EVM)")).toBeVisible();
  const projectUrl = page.url().split("?")[0];
  for (const tab of ["taches", "budget", "equipe", "temps", "depenses", "facturation"]) {
    await page.goto(`${projectUrl}?tab=${tab}`);
    await expectNoError(page);
  }
});

test("export CSV des indicateurs", async ({ page }) => {
  await loginDemo(page);
  const res = await page.request.get("/api/export/dashboard?year=2026");
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain("CA HT");
  const anon = await page.request.get("/api/export/dashboard", { headers: { cookie: "" } });
  expect([200, 401]).toContain(anon.status());
});

test("santé de l'application", async ({ request }) => {
  const res = await request.get("/api/health");
  expect((await res.json()).status).toBe("ok");
});

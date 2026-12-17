import { expect, test } from "@playwright/test";
import { expectNoError, registerCompany } from "./helpers";

test("simulateur : 2 000 TND brut, chef de famille, 2 enfants → net 1 544,727 TND", async ({ page }) => {
  await registerCompany(page, `sim-${Date.now()}`);
  await page.goto("/paie/simulateur");
  await page.getByLabel("Montant").fill("2000");
  await expect(page.getByTestId("simulator-result")).toContainText("1 544,727 TND");
  await page.getByRole("button", { name: "Net → Brut" }).click();
  await page.getByLabel("Montant").fill("1544.727");
  await expect(page.getByTestId("simulator-result")).toContainText(/2 000,00\d TND|1 999,99\d TND/);
});

test("paie : salarié → congé → calcul → variables → validation → bulletin → CNSS", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `paie-${Date.now()}`);
  await page.goto("/paie/salaries/nouveau");
  const f = page.getByTestId("employee-form");
  await f.getByLabel("Prénom *").fill("Ahmed");
  await f.getByLabel("Nom *", { exact: true }).fill("Ben Salah");
  await f.getByLabel(/^CIN/).fill("01234567");
  await f.getByLabel("Salaire de base mensuel (TND) *").fill("2000");
  await f.getByLabel(/Chef de famille/).check();
  await f.getByLabel(/Enfants à charge/).fill("2");
  await f.getByRole("button", { name: "Créer le salarié" }).click();
  await expect(page).toHaveURL(/\/paie\/salaries\/[0-9a-f-]{36}/);
  await expect(page.locator("main")).toContainText("1 544,727 TND");

  // Congé sans solde approuvé → absence pré-remplie sur la paie (synchro RH → Paie)
  await page.goto("/paie/conges");
  await page.getByLabel("Type").selectOption("unpaid");
  await page.getByLabel("Du").fill("2026-03-02");
  await page.getByLabel("Au").fill("2026-03-02");
  await page.getByRole("button", { name: "Enregistrer la demande" }).click();
  await expect(page.getByRole("status")).toContainText("Demande de congé enregistrée");
  await page.getByRole("button", { name: "Approuver" }).click();
  await expect(page.locator("main")).toContainText("Aucune demande en attente");

  await page.goto("/paie/calcul");
  await page.getByLabel("Mois").selectOption("3");
  await page.getByLabel("Année").fill("2026");
  await page.getByRole("button", { name: "Calculer la paie" }).click();
  await expect(page).toHaveURL(/\/paie\/calcul\/[0-9a-f-]{36}/);
  await expect(page.locator("main")).toContainText("1 j de congé sans solde");
  await expect(page.locator("main")).toContainText("1 923,077");

  await page.getByText("Saisir absences, heures sup., primes…").click();
  await page.getByLabel("Jours d'absence").fill("0");
  await page.getByRole("button", { name: "Recalculer" }).click();
  await expect(page.getByText("Bulletin recalculé")).toBeVisible();
  await expect(page.locator("main")).toContainText("1 544,727");

  await page.getByRole("button", { name: "Valider la paie" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Validée");

  const href = await page.getByRole("link", { name: "Bulletin" }).first().getAttribute("href");
  await page.goto(href!);
  await expectNoError(page);
  await expect(page.locator("body")).toContainText("Bulletin de paie");
  await expect(page.locator("body")).toContainText("Mars 2026");

  await page.goto("/paie/cnss?year=2026&q=1");
  await expect(page.locator("main")).toContainText("Ben Salah Ahmed");
  await page.goto("/paie/journal");
  await expect(page.locator("main")).toContainText("Ben Salah Ahmed");
  await page.goto("/paie/certificats?year=2026");
  await expect(page.locator("main")).toContainText("Ben Salah Ahmed");
});

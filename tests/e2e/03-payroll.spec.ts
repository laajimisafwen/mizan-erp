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

test("scénario paie : salarié → période → variables → validation → bulletin", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `paie-${Date.now()}`);
  await page.goto("/paie/salaries/nouveau");
  const f = page.getByTestId("employee-form");
  await f.getByLabel("Prénom *").fill("Ahmed");
  await f.getByLabel("Nom *", { exact: true }).fill("Ben Salah");
  await f.getByLabel("Salaire de base mensuel (TND) *").fill("2000");
  await f.getByLabel(/Chef de famille/).check();
  await f.getByLabel(/Enfants à charge/).fill("2");
  await f.getByRole("button", { name: "Créer le salarié" }).click();
  await expect(page).toHaveURL(/\/paie\/salaries\/[0-9a-f-]{36}/);
  await expect(page.locator("main")).toContainText("1 544,727 TND");

  await page.goto("/paie/periodes");
  await page.getByLabel("Mois").selectOption("3");
  await page.getByLabel("Année").fill("2026");
  await page.getByRole("button", { name: "Calculer la paie" }).click();
  await expect(page).toHaveURL(/\/paie\/periodes\/[0-9a-f-]{36}/);
  await expect(page.locator("main")).toContainText("1 544,727");

  await page.getByText("Saisir absences, heures sup, primes…").click();
  await page.getByLabel("Jours d'absence").fill("1");
  await page.getByRole("button", { name: "Recalculer" }).click();
  await expect(page.getByText("Bulletin recalculé")).toBeVisible();
  await expect(page.locator("main")).toContainText("1 923,077");

  await page.getByRole("button", { name: "Valider la paie" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Validée");

  const href = await page.getByRole("link", { name: "Bulletin" }).first().getAttribute("href");
  await page.goto(href!);
  await expectNoError(page);
  await expect(page.locator("body")).toContainText("Bulletin de paie");
  await expect(page.locator("body")).toContainText("Mars 2026");

  await page.goto("/paie/declarations?year=2026&q=1");
  await expect(page.locator("main")).toContainText("Ben Salah Ahmed");
});

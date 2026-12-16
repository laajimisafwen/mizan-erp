import { expect, type Page } from "@playwright/test";

export async function loginDemo(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("demo@mizan.tn");
  await page.getByLabel("Mot de passe").fill("Demo2026!");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

export async function registerCompany(page: Page, suffix: string) {
  await page.goto("/register");
  await page.getByLabel("Raison sociale *").fill(`E2E Société ${suffix}`);
  await page.getByLabel("Votre nom *").fill("Testeur E2E");
  await page.getByLabel("E-mail *").fill(`e2e-${suffix}@mizan.tn`);
  await page.getByLabel(/Mot de passe/).fill("TestE2E2026!");
  await page.getByRole("button", { name: "Créer mon espace" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** Échoue si la page affiche une erreur Next.js ou une erreur serveur. */
export async function expectNoError(page: Page) {
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("Une erreur technique");
  await expect(page.locator("body")).not.toContainText("This page could not be found");
}

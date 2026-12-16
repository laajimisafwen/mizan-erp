import { expect, test } from "@playwright/test";
import { registerCompany } from "./helpers";

test("scénario projet en régie : équipe → activation → temps → approbation → facture", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `projet-${Date.now()}`);

  // Pré-requis : client + salarié
  await page.goto("/ventes/clients");
  await page.getByTestId("customer-form").getByLabel("Raison sociale / Nom *").fill("Client Projet");
  await page.getByTestId("customer-form").getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByRole("status")).toContainText("Client créé");
  await page.goto("/paie/salaries/nouveau");
  const f = page.getByTestId("employee-form");
  await f.getByLabel("Prénom *").fill("Karim");
  await f.getByLabel("Nom *", { exact: true }).fill("Consultant");
  await f.getByLabel("Salaire de base mensuel (TND) *").fill("3000");
  await f.getByLabel(/Coût horaire projet/).fill("25");
  await f.getByLabel(/Prix de vente horaire/).fill("90");
  await f.getByRole("button", { name: "Créer le salarié" }).click();
  await expect(page).toHaveURL(/\/paie\/salaries\/[0-9a-f-]{36}/);

  // Projet
  await page.goto("/projets");
  await page.getByLabel("Nom du projet *").fill("Projet E2E");
  await page.getByLabel("Client").selectOption({ label: "Client Projet" });
  await page.getByRole("button", { name: "Créer le projet" }).click();
  await expect(page).toHaveURL(/\/projets\/[0-9a-f-]{36}/);
  const projectUrl = page.url().split("?")[0];

  await page.goto(`${projectUrl}?tab=budget`);
  await page.getByLabel("Description *").fill("Main-d'œuvre");
  await page.getByLabel("Coût prévu (TND)").fill("2500");
  await page.getByLabel("Revenu prévu (TND)").fill("9000");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByText("Ligne budgétaire ajoutée")).toBeVisible();

  await page.goto(`${projectUrl}?tab=equipe`);
  await page.getByRole("button", { name: "Affecter" }).click();
  await expect(page.getByText("Membre affecté")).toBeVisible();

  await page.getByRole("button", { name: "Démarrer / reprendre" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("En cours");

  await page.goto(`${projectUrl}?tab=temps`);
  await page.getByLabel("Heures *").fill("8");
  await page.getByLabel("Description").fill("Atelier de cadrage");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Temps enregistré")).toBeVisible();

  // Approbation depuis l'écran central
  await page.goto("/temps");
  await page.getByRole("button", { name: "Approuver la sélection" }).first().click();
  await expect(page.locator("main")).toContainText("Rien à approuver");
  await expect(page.locator("main")).toContainText("Approuvé");

  // Indicateurs puis facturation
  await page.goto(projectUrl);
  await expect(page.locator("main")).toContainText("720,000 TND"); // 8 h × 90
  await page.goto(`${projectUrl}?tab=facturation`);
  await page.getByRole("button", { name: "Générer la facture brouillon" }).click();
  await expect(page).toHaveURL(/\/ventes\/document\//);
  await expect(page.getByTestId("doc-totals")).toContainText("720,000 TND");
  await expect(page.locator("main")).toContainText("Karim Consultant");
});

import { expect, test } from "@playwright/test";
import { registerCompany } from "./helpers";

test("projet en régie : équipe → activation → temps → approbation → réels → proposition de facture", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `projet-${Date.now()}`);

  await page.goto("/facture/clients");
  await page.getByTestId("customer-form").getByLabel("Raison sociale / Nom *").fill("Client Projet");
  await page.getByTestId("customer-form").getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByRole("status")).toContainText("Client créé");
  await page.goto("/paie/salaries/nouveau");
  const f = page.getByTestId("employee-form");
  await f.getByLabel("Prénom *").fill("Karim");
  await f.getByLabel("Nom *", { exact: true }).fill("Consultant");
  await f.getByLabel("Salaire de base mensuel (TND) *").fill("3000");
  await f.getByLabel(/Coût horaire/).fill("25");
  await f.getByLabel(/Prix de vente horaire/).fill("90");
  await f.getByRole("button", { name: "Créer le salarié" }).click();
  await expect(page).toHaveURL(/\/paie\/salaries\/[0-9a-f-]{36}/);

  await page.goto("/projets/projets");
  await page.getByLabel("Nom du projet *").fill("Projet E2E");
  await page.getByLabel("Client").selectOption({ label: "Client Projet" });
  await page.getByRole("button", { name: "Créer le projet" }).click();
  await expect(page).toHaveURL(/\/projets\/projets\/[0-9a-f-]{36}/);
  const projectUrl = page.url().split("?")[0];

  await page.goto(`${projectUrl}?tab=budget`);
  await page.getByLabel("Description *").fill("Main-d'œuvre");
  await page.getByLabel("Coût prévu (TND)").fill("2500");
  await page.getByLabel("Revenu prévu (TND)").fill("9000");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByText("Ligne budgétaire ajoutée")).toBeVisible();

  await page.goto(`${projectUrl}?tab=equipe`);
  await page.getByRole("button", { name: "Affecter" }).click();
  await expect(page.getByText("Ressource affectée")).toBeVisible();

  await page.getByRole("button", { name: "Démarrer / reprendre" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("En cours");

  await page.goto(`${projectUrl}?tab=temps`);
  await page.getByLabel("Heures *").fill("8");
  await page.getByLabel("Description").fill("Atelier de cadrage");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Temps enregistré")).toBeVisible();

  await page.goto("/projets/approbations");
  await page.getByRole("button", { name: "Approuver la sélection" }).first().click();
  await expect(page.locator("main")).toContainText("Aucune saisie en attente");

  await page.goto(`${projectUrl}?tab=reels`);
  await expect(page.locator("main")).toContainText("Vente non facturée");
  await expect(page.locator("main")).toContainText("720,000");

  await page.goto(`${projectUrl}?tab=facturation`);
  await page.getByRole("button", { name: /Créer la facture brouillon/ }).click();
  await expect(page).toHaveURL(/\/facture\/document\//);
  await expect(page.getByTestId("doc-totals")).toContainText("720,000 TND");
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/FA-\d{4}-00001/);

  await page.goto(`${projectUrl}?tab=reels`);
  await expect(page.locator("main")).toContainText("Vente facturée");
});

test("cycle commercial Project Operations : rôle → tarifs → opportunité → devis → gagné → contrat", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `po-${Date.now()}`);
  await page.goto("/facture/clients");
  await page.getByTestId("customer-form").getByLabel("Raison sociale / Nom *").fill("Client PO");
  await page.getByTestId("customer-form").getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByRole("status")).toContainText("Client créé");

  await page.goto("/projets/roles");
  await page.getByLabel("Nom *").fill("Consultant");
  await page.getByRole("button", { name: "Créer" }).click();
  await expect(page.getByRole("status")).toContainText("Rôle créé");

  await page.goto("/projets/tarifs");
  await page.getByLabel("Nom *").fill("Vente 2026");
  await page.getByLabel("Liste par défaut").check();
  await page.getByRole("button", { name: "Créer" }).click();
  await expect(page.getByRole("status")).toContainText("Liste de prix créée");
  await page.getByLabel("Rôle").first().selectOption({ label: "Consultant" });
  await page.getByLabel("Prix / h").first().fill("100");
  await page.getByRole("button", { name: "Enregistrer" }).first().click();
  await expect(page.locator("main")).toContainText("100,000");

  await page.goto("/projets/opportunites");
  await page.getByLabel("Intitulé *").fill("Déploiement CRM");
  await page.getByLabel("Valeur estimée HT").fill("20000");
  await page.getByRole("button", { name: "Créer" }).click();
  await expect(page.getByRole("status")).toContainText("Opportunité créée");
  await page.getByRole("link", { name: "Créer un devis" }).click();
  await page.getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/projets\/devis\/[0-9a-f-]{36}/);

  await page.getByLabel("Intitulé (devient un projet) *").fill("Lot unique");
  await page.getByRole("button", { name: "Ajouter la ligne" }).click();
  await expect(page.getByRole("status")).toContainText("Ligne ajoutée");
  await page.getByLabel("Heures").fill("100");
  await page.getByRole("button", { name: "+ Estimation" }).click();
  await expect(page.locator("main")).toContainText("10 000,000 TND");
  await page.getByRole("button", { name: /Activer/ }).click();
  await page.getByRole("button", { name: /Gagné/ }).click();
  await expect(page).toHaveURL(/\/projets\/contrats/);
  await expect(page.locator("main")).toContainText("Déploiement CRM — Lot unique");

  await page.goto("/projets/ressources/demandes");
  await expect(page.locator("main")).toContainText("Consultant");
});

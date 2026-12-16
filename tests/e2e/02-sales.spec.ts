import { expect, test } from "@playwright/test";
import { expectNoError, registerCompany } from "./helpers";

test("scénario facturation complet : client → article → devis → facture → règlement → impression", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `ventes-${Date.now()}`);

  // Client avec retenue à la source
  await page.goto("/ventes/clients");
  const form = page.getByTestId("customer-form");
  await form.getByLabel("Raison sociale / Nom *").fill("Client Test SA");
  await form.getByLabel("Matricule fiscal").fill("1234567/A/M/000");
  await form.getByLabel("Retenue à la source (%)").selectOption("1.5");
  await form.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByRole("status")).toContainText("Client créé");
  await expect(page.getByRole("link", { name: "Client Test SA" })).toBeVisible();

  // Matricule invalide
  await form.getByLabel("Raison sociale / Nom *").fill("Mauvais");
  await form.getByLabel("Matricule fiscal").fill("ABC");
  await form.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Matricule fiscal invalide");

  // Article
  await page.goto("/ventes/articles");
  await page.getByLabel("Désignation *").fill("Journée d'audit");
  await page.getByLabel("Prix unitaire HT (TND) *").fill("1000");
  await page.getByRole("button", { name: "Créer l'article" }).click();
  await expect(page.getByRole("status")).toContainText("Article créé");

  // Devis
  await page.goto("/ventes/devis/nouveau");
  const editor = page.getByTestId("document-editor");
  await editor.locator('select[name="customer"]').selectOption({ label: "CL-0001 · Client Test SA" });
  const line = page.getByTestId("doc-line").first();
  await line.getByLabel("Article").selectOption({ index: 1 });
  await line.getByLabel("Quantité").fill("2");
  await expect(page.getByTestId("totals")).toContainText("2 000,000 TND");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page).toHaveURL(/\/ventes\/document\//);
  await page.getByRole("button", { name: "Numéroter & envoyer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DV-2026-00001", { timeout: 15000 });
  await page.getByRole("button", { name: "Accepté" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Accepté");
  await page.getByRole("button", { name: "Transformer en facture" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Facture");

  // Facture : TTC = 2 000 + 380 TVA + 1 timbre = 2 381 ; RS 1,5 % sur 2 380 = 35,700 → net 2 345,300
  const totals = page.getByTestId("doc-totals");
  await expect(totals).toContainText("2 381,000 TND");
  await expect(totals).toContainText("35,700 TND");
  await expect(totals).toContainText("2 345,300 TND");
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/FA-\d{4}-00001/);

  // Règlement partiel puis solde
  const pay = page.getByTestId("payment-form");
  await pay.getByLabel("Montant (TND)").fill("1000");
  await pay.getByRole("button", { name: "Enregistrer le règlement" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Partiellement payée");
  await pay.getByLabel("Montant (TND)").fill("5000");
  await pay.getByRole("button", { name: "Enregistrer le règlement" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("dépasse le reste à payer");
  await pay.getByLabel("Montant (TND)").fill("1345.300");
  await pay.getByRole("button", { name: "Enregistrer le règlement" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Payée");

  // Impression
  const url = page.url().replace("/ventes/document/", "/imprimer/document/");
  await page.goto(url);
  await expectNoError(page);
  await expect(page.locator("body")).toContainText("Deux mille trois cent quatre-vingt-un dinars");
  await expect(page.locator("img[alt='QR code']")).toBeVisible();
});

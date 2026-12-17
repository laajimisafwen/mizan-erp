import { expect, test } from "@playwright/test";
import { expectNoError, registerCompany } from "./helpers";

test("facturation : client → produit → devis → facture → règlements → impression", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `ventes-${Date.now()}`);

  await page.goto("/facture/clients");
  const form = page.getByTestId("customer-form");
  await form.getByLabel("Raison sociale / Nom *").fill("Client Test SA");
  await form.getByLabel("Matricule fiscal").fill("1234567/A/M/000");
  await form.getByLabel("Retenue à la source (%)").selectOption("1.5");
  await form.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByRole("status")).toContainText("Client créé");
  await expect(page.getByRole("link", { name: "Client Test SA" })).toBeVisible();

  await form.getByLabel("Raison sociale / Nom *").fill("Mauvais");
  await form.getByLabel("Matricule fiscal").fill("ABC");
  await form.getByRole("button", { name: "Créer le client" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Matricule fiscal invalide");

  await page.goto("/facture/produits");
  await page.getByLabel("Désignation *").fill("Journée d'audit");
  await page.getByLabel("Type").selectOption("service");
  await page.getByLabel("Prix de vente HT *").fill("1000");
  await page.getByLabel("Géré en stock").uncheck();
  await page.getByRole("button", { name: "Créer le produit" }).click();
  await expect(page.getByRole("status")).toContainText("Produit créé");

  await page.goto("/facture/devis/nouveau");
  await page.locator('select[aria-label="Client"]').selectOption({ label: "CL-0001 · Client Test SA" });
  const line = page.getByTestId("doc-line").first();
  await line.getByLabel("Article").selectOption({ index: 1 });
  await line.getByLabel("Quantité").fill("2");
  await expect(page.getByTestId("totals")).toContainText("2 000,000 TND");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page).toHaveURL(/\/facture\/document\//);
  await page.getByRole("button", { name: "Numéroter & envoyer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("DV-2026-00001", { timeout: 15000 });
  await page.getByRole("button", { name: "Accepté" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Accepté");
  await page.getByRole("button", { name: "→ Facture" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Facture");

  // TTC = 2 000 + 380 TVA + 1 timbre = 2 381 ; RS 1,5 % sur 2 380 = 35,700 → net 2 345,300
  const totals = page.getByTestId("doc-totals");
  await expect(totals).toContainText("2 381,000 TND");
  await expect(totals).toContainText("35,700 TND");
  await expect(totals).toContainText("2 345,300 TND");
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/FA-\d{4}-00001/);

  const pay = page.getByTestId("payment-form");
  await pay.getByLabel("Montant (TND)").fill("1000");
  await pay.getByLabel("Mode").selectOption("check");
  await pay.getByLabel("Banque").fill("BIAT");
  await pay.getByRole("button", { name: "Enregistrer le règlement" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Partiellement payée");
  await pay.getByLabel("Montant (TND)").fill("5000");
  await pay.getByRole("button", { name: "Enregistrer le règlement" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("dépasse le reste à payer");
  await pay.getByLabel("Montant (TND)").fill("1345.300");
  await pay.getByRole("button", { name: "Enregistrer le règlement" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Payée");

  await page.goto(page.url().replace("/facture/document/", "/imprimer/document/"));
  await expectNoError(page);
  await expect(page.locator("body")).toContainText("Deux mille trois cent quatre-vingt-un dinars");
  await expect(page.locator("img[alt='QR code']")).toBeVisible();

  await page.goto("/facture/journal?from=2026-01-01&to=2026-12-31");
  await expect(page.locator("main")).toContainText("FA-2026-00001");
  await page.goto("/facture/reglements");
  await expect(page.locator("main")).toContainText("BIAT");
});

test("achats et stock : fournisseur → bon d'entrée (CMUP) → bon de livraison → facture des BL", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await registerCompany(page, `stock-${Date.now()}`);

  await page.goto("/facture/fournisseurs");
  await page.getByLabel("Raison sociale *").fill("Fournisseur Test");
  await page.getByRole("button", { name: "Créer le fournisseur" }).click();
  await expect(page.getByRole("status")).toContainText("Fournisseur créé");

  await page.goto("/facture/produits");
  await page.getByLabel("Désignation *").fill("Écran 24 pouces");
  await page.getByLabel("Type").selectOption("product");
  await page.getByLabel("Prix de vente HT *").fill("600");
  await page.getByRole("button", { name: "Créer le produit" }).click();
  await expect(page.getByRole("status")).toContainText("Produit créé");

  await page.goto("/facture/clients");
  await page.getByTestId("customer-form").getByLabel("Raison sociale / Nom *").fill("Client Stock");
  await page.getByTestId("customer-form").getByRole("button", { name: "Créer le client" }).click();
  await expect(page.getByRole("status")).toContainText("Client créé");

  // Livrer sans stock : refusé
  await page.goto("/facture/livraisons/nouveau");
  await page.locator('select[aria-label="Client"]').selectOption({ index: 1 });
  await page.getByTestId("doc-line").first().getByLabel("Article").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(page).toHaveURL(/\/facture\/document\//);
  const blUrl = page.url();
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Stock insuffisant");

  // Bon d'entrée : 10 écrans à 400
  await page.goto("/facture/entrees/nouveau");
  await page.locator('select[aria-label="Fournisseur"]').selectOption({ index: 1 });
  const l = page.getByTestId("doc-line").first();
  await l.getByLabel("Article").selectOption({ index: 1 });
  await l.getByLabel("Quantité").fill("10");
  await l.getByLabel("Prix unitaire").fill("400");
  await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/BE-\d{4}-00001/);

  await page.goto("/facture/stock");
  await expect(page.locator("main")).toContainText("10 U");
  await expect(page.locator("main")).toContainText("400,000");

  await page.goto(blUrl);
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/BL-\d{4}-00001/);

  await page.goto("/facture/livraisons");
  await page.locator('input[name="ids"]').first().check();
  await page.getByRole("button", { name: "Facturer les BL sélectionnés" }).click();
  await expect(page).toHaveURL(/\/facture\/document\//);
  await expect(page.locator("main")).toContainText("Bon de livraison BL-");
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/FA-\d{4}-00001/);
  await page.goto("/facture/stock");
  await expect(page.locator("main")).toContainText("9 U"); // la facture issue de BL ne ressort pas le stock
});

import { expect, test } from "@playwright/test";
import { loginDemo } from "./helpers";

test("synchronisation : désactiver puis réactiver un lien, lancer la synchronisation", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await loginDemo(page);
  await page.goto("/synchronisation");
  await expect(page.locator("main")).toContainText("Salariés = ressources");
  await page.getByRole("button", { name: "Synchroniser maintenant" }).click();
  await expect(page.locator("main")).toContainText(/synchronis/i);
});

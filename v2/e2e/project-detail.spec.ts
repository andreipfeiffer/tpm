import { expect, field, sql, test, toast } from "./fixtures.ts";
import type { Page } from "@playwright/test";

async function setStatus(page: Page, status: string) {
  await page.locator("wa-select[name=status]").click();
  await page.getByRole("option", { name: status, exact: true }).click();
  await expect(toast(page)).toContainText(`Status changed to "${status}".`);
}

test("the status history lists every change, newest first", async ({ page }) => {
  await page.goto("/projects/26");
  await setStatus(page, "started");
  await setStatus(page, "finished");
  await expect(page.locator(".app-timeline li .app-status")).toHaveText(["finished", "started", "on hold"]);
});

test("the client link opens the client's page", async ({ page }) => {
  await page.goto("/projects/26");
  await page.locator(".app-dl").getByRole("link", { name: "Initech" }).click();
  await expect(page).toHaveURL(/\/clients\/3$/);
  await expect(page.getByRole("heading", { name: "Initech" })).toBeVisible();
});

test("delete from the project page goes back to the list", async ({ page }) => {
  await page.goto("/projects/26");
  await page.getByRole("button", { name: "Delete Project 26" }).click();
  await page.locator("#delete-dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(toast(page)).toContainText("Project deleted.");
  await expect(page.getByRole("link", { name: "Project 26", exact: true })).toHaveCount(0);
});

test("a deleted or unknown project shows the not-found page", async ({ page }) => {
  await sql("UPDATE projects SET deleted_at = NOW() WHERE id = 26");
  for (const url of ["/projects/26", "/projects/26/edit", "/projects/99999"]) {
    const res = await page.goto(url);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  }
});

test("a final price replaces the estimate in reports", async ({ page }) => {
  // Project 01 was paid in January 2024 with no final price: it counts at its 100 estimate.
  // January 2024 holds Projects 01, 13 and 25: 100 + 1,300 + 2,500.
  const january = page.locator("tr", { hasText: "January 2024" }).locator("td").last();
  await page.goto("/reports?year=2024");
  await expect(january).toHaveText("3,900 EUR");

  await page.goto("/projects/1/edit");
  await field(page, "priceFinal").fill("1000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(toast(page)).toContainText("Project saved.");

  await page.goto("/reports?year=2024");
  await expect(january).toHaveText("4,800 EUR");
});

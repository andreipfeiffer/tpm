import { expect, test, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "../test/helpers.ts";

async function login(page: Page) {
  await page.goto("/login");
  await page.locator('wa-input[name="email"] input').fill(TEST_EMAIL);
  await page.locator('wa-input[name="password"] input').fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("projects: tabs and pagination", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await page.getByRole("link", { name: /Paid/ }).click();
  await expect(page.getByText("Showing 1–20 of 25 projects")).toBeVisible();
  await page.locator('a[rel="next"]').click();
  await expect(page).toHaveURL(/status=paid&page=2/);
  await expect(page.getByText("Showing 21–25 of 25 projects")).toBeVisible();
});

test("create a project, picking a client from the suggestions", async ({ page }) => {
  await page.getByRole("link", { name: "New project" }).first().click();
  await page.locator('wa-input[name="name"] input').fill("E2E brochure");
  await page.locator('wa-input[name="clientName"] input').pressSequentially("glo");
  await page.getByRole("option", { name: "Globex" }).click();
  await page.locator('wa-input[name="priceEstimated"] input').fill("1200");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "E2E brochure" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Globex" })).toBeVisible();
  await expect(page.getByText('Project "E2E brochure" was created.')).toBeVisible();
});

test("the list shows the status as text; it is changed on the project page", async ({ page }) => {
  const row = page.locator("tr", { hasText: "Project 26" });
  await expect(row.locator("wa-select")).toHaveCount(0);
  await expect(row.locator(".app-status")).toHaveText("on hold");
  await row.getByRole("link", { name: "Project 26", exact: true }).click();
  await page.locator("wa-select[name=status]").click();
  await page.getByRole("option", { name: "started" }).click();
  await expect(page.getByText('Status changed to "started".')).toBeVisible();
  await expect(page.locator("wa-select[name=status]")).toHaveAttribute("value", "started");
});

test("delete a project through the confirmation dialog", async ({ page }) => {
  await page.getByRole("button", { name: "Delete Project 27" }).click();
  const dialog = page.locator("#delete-dialog");
  await expect(dialog.getByText("Delete Project 27?")).toBeVisible();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Project deleted.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Project 27", exact: true })).toHaveCount(0);
});

test("reports draw a chart", async ({ page }) => {
  await page.getByRole("link", { name: "Reports" }).click();
  await expect(page.locator("canvas#chart")).toBeVisible();
  await page.getByRole("link", { name: "Income per year" }).click();
  await expect(page.getByRole("cell", { name: "2024" })).toBeVisible();
});

test("the account button opens settings, which has log out", async ({ page }) => {
  await page.getByRole("link", { name: TEST_EMAIL }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("on a phone the list keeps fewer tabs and columns, as in v1", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  const tabs = page.getByRole("navigation", { name: "Filter projects by status" }).getByRole("link");
  await expect(tabs).toHaveText([/Active/, /Finished/, /Paid/, /Cancelled/]);
  await expect(page.getByRole("columnheader")).toHaveText(["Project", "Status", "Deadline"]);
  const table = page.locator(".app-table--projects");
  const fits = await table.evaluate((t) => t.getBoundingClientRect().width <= (t.parentElement?.clientWidth ?? 0));
  expect(fits).toBe(true);
});

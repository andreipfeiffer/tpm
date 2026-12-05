import { expect, test } from "./fixtures.ts";

test("a month's project count opens the projects paid that month", async ({ page }) => {
  // January 2024 holds the paid Projects 01, 13 and 25
  await page.goto("/reports?year=2024");
  await page.locator("tr", { hasText: "January 2024" }).getByRole("link", { name: "3 projects" }).click();

  await expect(page).toHaveURL(/\/reports\/month\/2024-01$/);
  await expect(page.getByRole("heading", { name: "Paid in January 2024" })).toBeVisible();
  await expect(page.locator(".app-title-link")).toHaveText(["Project 01", "Project 13", "Project 25"]);
  await expect(page.getByText("3 projects, 3,900 EUR")).toBeVisible();

  // the breadcrumbs lead back to that year
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "2024" }).click();
  await expect(page).toHaveURL(/\/reports\?year=2024$/);
});

// Project 26 (seeded): on hold, client Initech, 2 days, 2,600 estimated, 2,650 final,
// added 01 Jan 2024, deadline 10 Sep 2027.
import { expect, field, test, toast } from "./fixtures.ts";
import type { Page } from "@playwright/test";

async function editProject26(page: Page) {
  await page.goto("/projects/26/edit");
  await expect(page.getByRole("heading", { name: "Edit Project 26" })).toBeVisible();
}

const save = (page: Page) => page.getByRole("button", { name: "Save changes" }).click();
const details = (page: Page) => page.locator(".app-dl");

test("edit a project", async ({ page }) => {
  await page.getByRole("link", { name: "Edit Project 26" }).click();
  await expect(page).toHaveURL(/\/projects\/26\/edit$/);
  await field(page, "name").fill("Project 26, revised");
  await field(page, "days").fill("5");
  await field(page, "priceEstimated").fill("3000");
  await field(page, "description").fill("Second round of changes");
  await save(page);

  await expect(page).toHaveURL(/\/projects\/26$/);
  await expect(toast(page)).toContainText("Project saved.");
  await expect(page.getByRole("heading", { name: "Project 26, revised" })).toBeVisible();
  await expect(details(page)).toContainText("5 days");
  await expect(details(page)).toContainText("3,000 EUR");
  await expect(page.getByText("Second round of changes")).toBeVisible();
});

test("invalid fields are marked and the form keeps what was typed", async ({ page }) => {
  await page.goto("/projects/new");
  await field(page, "priceEstimated").fill("-5");
  await field(page, "days").fill("2");
  await page.getByRole("button", { name: "Create project" }).click();

  await expect(page.getByText("Please fix the fields marked below.")).toBeVisible();
  await expect(page.getByText("Give the project a name.")).toBeVisible();
  await expect(page.getByText("Use a whole, positive amount.")).toBeVisible();
  await expect(field(page, "days")).toHaveValue("2");

  // the same on edit: nothing is saved
  await editProject26(page);
  await field(page, "name").fill("");
  await save(page);
  await expect(page.getByText("Give the project a name.")).toBeVisible();
  await page.goto("/projects/26");
  await expect(page.getByRole("heading", { name: "Project 26" })).toBeVisible();
});

test("typing a new client name creates the client with the project", async ({ page }) => {
  await page.goto("/projects/new");
  await field(page, "name").fill("Umbrella site");
  await field(page, "clientName").pressSequentially("Umbrella Corp");
  await expect(page.getByText('"Umbrella Corp" will be added as a new client')).toBeVisible();
  await page.getByRole("button", { name: "Create project" }).click();

  await expect(details(page).getByRole("link", { name: "Umbrella Corp" })).toBeVisible();
  await page.getByRole("link", { name: "Clients" }).click();
  await expect(page.locator("tr", { hasText: "Umbrella Corp" }).locator(".app-cell-num")).toHaveText("1");
});

test("clearing the client leaves the project without one", async ({ page }) => {
  await editProject26(page);
  await expect(field(page, "clientName")).toHaveValue("Initech");
  await field(page, "clientName").fill("");
  await save(page);
  await expect(details(page)).toContainText("No client");
});

test("clearing the deadline leaves the project without one", async ({ page }) => {
  await editProject26(page);
  await field(page, "dateEstimated").fill("");
  await save(page);
  await expect(details(page)).toContainText("No deadline");
  await page.getByRole("link", { name: "Projects", exact: true }).first().click();
  await expect(page.locator("tr", { hasText: "Project 26" })).toContainText("no deadline");
});

test("the date added can be changed", async ({ page }) => {
  await editProject26(page);
  await expect(field(page, "dateAdded")).toHaveValue("2024-01-01");
  await field(page, "dateAdded").fill("2023-03-15");
  await save(page);
  await expect(details(page)).toContainText("15 March 2023");
});

test("client suggestions work with the keyboard", async ({ page }) => {
  await page.goto("/projects/new");
  const client = field(page, "clientName");
  const options = page.getByRole("option");

  // every seeded client has an "e": Acme, Globex, Initech
  await client.pressSequentially("e");
  await expect(options).toHaveText(["Acme", "Globex", "Initech"]);
  await client.press("ArrowDown");
  await client.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await client.press("Enter");
  await expect(client).toHaveValue("Globex");
  await expect(options).toHaveCount(0);

  // Escape closes the list and keeps the text
  await client.fill("");
  await client.pressSequentially("in");
  await expect(options).toHaveText(["Initech"]);
  await client.press("Escape");
  await expect(page.locator("[data-suggestions]")).toBeHidden();
  await expect(client).toHaveValue("in");

  // no match: only the "new client" hint
  await client.fill("");
  await client.pressSequentially("zzz");
  await expect(page.getByText('"zzz" will be added as a new client')).toBeVisible();
  await expect(options).toHaveCount(0);
});

test("Cancel and the breadcrumbs leave without saving", async ({ page }) => {
  await editProject26(page);
  await field(page, "name").fill("Not saved");
  await page.locator("form").getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/projects\/26$/);
  await expect(page.getByRole("heading", { name: "Project 26" })).toBeVisible();

  await editProject26(page);
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await crumbs.getByRole("link", { name: "Project 26" }).click();
  await expect(page).toHaveURL(/\/projects\/26$/);
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL(/\/projects$/);

  await page.goto("/projects/new");
  await page.locator("form").getByRole("link", { name: "Cancel" }).click();
  await expect(page).toHaveURL(/\/projects$/);
});

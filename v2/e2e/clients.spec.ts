// Seeded clients: Acme (1), Globex (2) and Initech (3), with 15 projects each.
import { expect, field, isValid, sql, test, toast } from "./fixtures.ts";

const clientRows = (page: import("@playwright/test").Page) => page.locator(".app-table tbody tr .app-title-link");

test("search clients, then clear the search to see all again", async ({ page }) => {
  await page.goto("/clients");
  await field(page, "q").fill("glo");
  await field(page, "q").press("Enter");
  await expect(page).toHaveURL(/\/clients\?q=glo$/);
  await expect(clientRows(page)).toHaveText(["Globex"]);

  await page.locator('wa-input[name="q"]').getByRole("button", { name: "Clear entry" }).click();
  await expect(page).toHaveURL(/\/clients(\?q=)?$/);
  await expect(clientRows(page)).toHaveText(["Acme", "Globex", "Initech"]);

  await field(page, "q").fill("nothing like this");
  await field(page, "q").press("Enter");
  await expect(page.getByText('No clients match "nothing like this".')).toBeVisible();
});

test("add a client from the New client dialog", async ({ page }) => {
  await page.goto("/clients");
  await page.getByRole("button", { name: "New client" }).click();
  const dialog = page.locator("#new-client");
  // the dialog focuses the name field once it has opened; typing before that would jump fields
  await expect(dialog.locator('wa-input[name="name"] input')).toBeFocused();
  await dialog.locator('wa-input[name="name"] input').fill("Hooli");
  await dialog.locator('wa-textarea[name="description"] textarea').fill("Met at the conference");
  await dialog.getByRole("button", { name: "Add client" }).click();

  await expect(page).toHaveURL(/\/clients\/\d+$/);
  await expect(toast(page)).toContainText('Client "Hooli" was added.');
  await expect(page.getByRole("heading", { name: "Hooli" })).toBeVisible();
  await expect(page.getByText("Met at the conference")).toBeVisible();
  await expect(page.getByText("No projects here yet.")).toBeVisible();
});

test("edit a client's name and notes", async ({ page }) => {
  await page.goto("/clients/1");
  await page.getByRole("button", { name: "Edit" }).click();
  const dialog = page.locator("#edit-client");
  await expect(dialog.locator('wa-input[name="name"] input')).toHaveValue("Acme");
  await dialog.locator('wa-input[name="name"] input').fill("Acme Ltd");
  await dialog.locator('wa-textarea[name="description"] textarea').fill("Pays on time");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(toast(page)).toContainText("Client saved.");
  await expect(page.getByRole("heading", { name: "Acme Ltd" })).toBeVisible();
  await expect(page.getByText("Pays on time")).toBeVisible();
  // the projects show the new name too
  await page.goto("/projects");
  await expect(page.locator("tr", { hasText: "Project 27" }).locator(".app-row-client")).toHaveText("Acme Ltd");
});

test("deleting a client keeps its projects, without a client", async ({ page }) => {
  await page.goto("/clients/2");
  await page.getByRole("button", { name: "Delete client" }).click();
  const dialog = page.locator("#delete-client");
  await expect(dialog).toContainText("Its 15 project(s) are kept, without a client.");
  await dialog.getByRole("button", { name: "Delete" }).click();

  await expect(page).toHaveURL(/\/clients$/);
  await expect(toast(page)).toContainText('Client "Globex" was deleted.');
  await expect(clientRows(page)).toHaveText(["No client", "Acme", "Initech"]);
  await expect(page.locator("tr", { hasText: "No client" }).locator(".app-cell-num")).toHaveText("15");
});

test("a client name needs at least 2 characters", async ({ page }) => {
  await page.goto("/clients");
  await page.getByRole("button", { name: "New client" }).click();
  const dialog = page.locator("#new-client");
  await dialog.locator('wa-input[name="name"] input').fill("A");
  await dialog.getByRole("button", { name: "Add client" }).click();
  // the browser refuses the form: the dialog stays open and nothing is added
  await expect(dialog).toHaveAttribute("open", "");
  expect(await isValid(dialog.locator('wa-input[name="name"]'))).toBe(false);
  const [row] = await sql("SELECT COUNT(*) AS n FROM clients");
  expect(row.n).toBe(3);

  // the same when renaming
  await page.goto("/clients/1");
  await page.getByRole("button", { name: "Edit" }).click();
  const edit = page.locator("#edit-client");
  await edit.locator('wa-input[name="name"] input').fill("A");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveAttribute("open", "");
  await page.goto("/clients/1");
  await expect(page.getByRole("heading", { name: "Acme" })).toBeVisible();
});

test("the No client page lists projects without a client", async ({ page }) => {
  await sql("UPDATE projects SET client_id = NULL WHERE id IN (26, 28)");
  await page.goto("/clients");
  const row = page.locator("tr", { hasText: "No client" });
  await expect(row.locator(".app-cell-num")).toHaveText("2");
  await row.getByRole("link", { name: "No client" }).click();

  await expect(page).toHaveURL(/\/clients\/none$/);
  await expect(page.getByRole("heading", { name: "No client" })).toBeVisible();
  await expect(page.locator(".app-title-link")).toHaveText(["Project 28", "Project 26"]); // by deadline: February, then September;
  // no edit or delete for this pseudo-client
  await expect(page.getByRole("button", { name: "Delete client" })).toHaveCount(0);
});

test("a client's page lists its projects, a page at a time", async ({ page }) => {
  const extra = Array.from({ length: 10 }, (_, i) => [1, 1, `Extra ${i + 1}`, "on hold", "2024-01-01", "2027-10-01"]);
  await sql("INSERT INTO projects (user_id, client_id, name, status, date_added, date_estimated) VALUES ?", [extra]);
  await page.goto("/clients");
  await page.getByRole("link", { name: "Acme" }).click();

  await expect(page.getByText("Showing 1–20 of 25 projects")).toBeVisible();
  await expect(page.locator(".app-title-link")).toHaveCount(20);
  await page.locator('a[rel="next"]').click();
  await expect(page).toHaveURL(/\/clients\/1\?page=2$/);
  await expect(page.getByText("Showing 21–25 of 25 projects")).toBeVisible();
  // only Acme's projects
  await expect(page.locator(".app-row-client")).toHaveCount(0);
});

test("New project on a client's page fills in the client", async ({ page }) => {
  await page.goto("/clients/3");
  await page.getByRole("link", { name: "New project" }).click();
  await expect(field(page, "clientName")).toHaveValue("Initech");
  await field(page, "name").fill("Initech intranet");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.locator(".app-dl").getByRole("link", { name: "Initech" })).toBeVisible();
  await page.goto("/clients");
  await expect(page.locator("tr", { hasText: "Initech" }).locator(".app-cell-num")).toHaveText("16");
});

test("the clients list pages 25 clients at a time", async ({ page }) => {
  const extra = Array.from({ length: 30 }, (_, i) => [1, `Zeta ${String(i + 1).padStart(2, "0")}`]);
  await sql("INSERT INTO clients (user_id, name) VALUES ?", [extra]);
  await page.goto("/clients");
  await expect(page.getByText("Showing 1–25 of 33 clients")).toBeVisible();
  await page.locator('a[rel="next"]').click();
  await expect(page).toHaveURL(/\/clients\?page=2$/);
  await expect(page.getByText("Showing 26–33 of 33 clients")).toBeVisible();
  await expect(clientRows(page).last()).toHaveText("Zeta 30");
});

test("the Projects column counts each client's projects", async ({ page }) => {
  await sql("UPDATE projects SET client_id = 1 WHERE id IN (26, 28)"); // Initech and Globex → Acme
  await sql("UPDATE projects SET deleted_at = NOW() WHERE id = 29"); // an Initech project, deleted
  await page.goto("/clients");
  const count = (name: string) => page.locator("tr", { hasText: name }).locator(".app-cell-num");
  await expect(count("Acme")).toHaveText("17");
  await expect(count("Globex")).toHaveText("14");
  await expect(count("Initech")).toHaveText("13");
});

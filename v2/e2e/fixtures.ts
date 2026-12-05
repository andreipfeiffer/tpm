// Shared setup for the browser tests: every test starts from the same seeded data
// (see seed() in test/helpers.ts), so tests can change data without affecting each other.
import { test as base, expect, type Page } from "@playwright/test";
import { closeDatabase, seed, TEST_EMAIL, TEST_PASSWORD } from "../test/helpers.ts";

export { expect, TEST_EMAIL, TEST_PASSWORD };

/** Runs SQL against the test database, for setting up cases the UI can't reach quickly. */
export async function sql(statement: string, params: unknown[] = []): Promise<any> {
  const { pool } = await import("../src/db/client.ts");
  const [result] = await pool.query(statement, params);
  return result;
}

export async function login(page: Page, email = TEST_EMAIL, password = TEST_PASSWORD) {
  await page.locator('wa-input[name="email"] input').fill(email);
  await page.locator('wa-input[name="password"] input').fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** Whether the browser accepts a form field's value (required, minlength…). */
export const isValid = (locator: import("@playwright/test").Locator) =>
  locator.evaluate((el) => (el as unknown as { validity: { valid: boolean } }).validity.valid);

/** The flash toast at the top of the page. */
export const toast = (page: Page) => page.locator(".app-toast");

/** The input inside a Web Awesome field, by its name. */
export const field = (page: Page, name: string) => page.locator(`[name="${name}"] input, [name="${name}"] textarea`).first();

type Fixtures = { anonymous: Page };
type WorkerFixtures = { database: void };

export const test = base.extend<Fixtures & { reseed: void }, WorkerFixtures>({
  // one connection pool per worker, closed when the worker ends
  database: [
    async ({}, use) => {
      await use();
      await closeDatabase();
    },
    { scope: "worker" },
  ],
  // fresh data before every test
  reseed: [
    async ({ database }, use) => {
      void database;
      await seed();
      await use();
    },
    { auto: true },
  ],
  // the default `page` is logged in as the seeded user
  page: async ({ page }, use) => {
    await page.goto("/login");
    await login(page);
    await expect(page).toHaveURL(/\/projects$/);
    await use(page);
  },
  // a page that is not logged in
  anonymous: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await use(page);
    await context.close();
  },
});

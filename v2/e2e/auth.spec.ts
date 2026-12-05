import { expect, login, sql, test } from "./fixtures.ts";

test("a wrong password shows an error and keeps the email", async ({ anonymous: page }) => {
  await page.goto("/login");
  await login(page, "test@example.com", "not the password");
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  await expect(page.locator('wa-input[name="email"]')).toHaveAttribute("value", "test@example.com");
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("after logging in you land on the page you asked for", async ({ anonymous: page }) => {
  await page.goto("/clients?q=glo");
  await expect(page).toHaveURL(/\/login\?next=%2Fclients%3Fq%3Dglo$/);
  await login(page);
  await expect(page).toHaveURL(/\/clients\?q=glo$/);
  await expect(page.getByRole("link", { name: "Globex" })).toBeVisible();
});

test("an expired session sends you back to log in", async ({ page }) => {
  await sql("UPDATE sessions SET expires_at = NOW() - INTERVAL 1 MINUTE");
  await page.getByRole("link", { name: "Clients" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fclients$/);
  await login(page);
  await expect(page).toHaveURL(/\/clients$/);
});

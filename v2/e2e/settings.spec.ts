import type { Locator, Page } from "@playwright/test";
import { expect, field, isValid, login, test, TEST_PASSWORD, toast } from "./fixtures.ts";

const passwordCard = (page: Page) => page.locator("wa-card", { hasText: "Change password" });
const separatorsCard = (page: Page) => page.locator("wa-card", { hasText: "Date separators" });

async function changePassword(card: Locator, current: string, next: string, repeat = next) {
  await card.locator('wa-input[name="current"] input').fill(current);
  await card.locator('wa-input[name="password"] input').fill(next);
  await card.locator('wa-input[name="confirm"] input').fill(repeat);
  await card.getByRole("button", { name: "Change password" }).click();
}

test("change the password", async ({ page }) => {
  await page.goto("/settings");
  const card = passwordCard(page);

  await changePassword(card, "not my password", "a new password");
  await expect(toast(page)).toContainText("The current password is wrong.");

  await changePassword(card, TEST_PASSWORD, "a new password", "another password");
  await expect(toast(page)).toContainText("The two new passwords don't match.");

  // too short: the browser refuses the form before it is sent
  await card.locator('wa-input[name="current"] input').fill(TEST_PASSWORD);
  await card.locator('wa-input[name="password"] input').fill("short");
  await card.locator('wa-input[name="confirm"] input').fill("short");
  await card.getByRole("button", { name: "Change password" }).click();
  expect(await isValid(card.locator('wa-input[name="password"]'))).toBe(false);

  await changePassword(card, TEST_PASSWORD, "a new password");
  await expect(toast(page)).toContainText("Password changed.");

  // the new password works, the old one doesn't
  await page.getByRole("button", { name: "Log out" }).click();
  await login(page, undefined, TEST_PASSWORD);
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  await login(page, undefined, "a new password");
  await expect(page).toHaveURL(/\/projects$/);
});

test("add separators, every year or once, and see them in the list", async ({ page }) => {
  await page.goto("/settings");
  const card = separatorsCard(page);

  await field(page, "date").fill("2025-05-12");
  await card.getByRole("button", { name: "Add separator" }).click();
  await expect(toast(page)).toContainText("Added a separator on 12 May, every year.");

  await field(page, "date").fill("2027-03-01");
  await separatorsCard(page).getByRole("radio", { name: "Only once" }).click();
  await separatorsCard(page).getByRole("button", { name: "Add separator" }).click();
  await expect(toast(page)).toContainText("Added a separator on 1 March 2027, once.");

  // yearly ones first, then single dates
  await expect(separatorsCard(page).locator(".app-separator-list li")).toHaveText([
    /1 January\s*every year/,
    /12 May\s*every year/,
    /1 March 2027\s*once/,
  ]);

  await page.goto("/projects");
  await expect(page.locator(".app-separator")).toHaveText(["from 01 March 2027", "from 12 May 2027"]);
});

test("remove a separator", async ({ page }) => {
  await page.goto("/settings");
  await separatorsCard(page).getByRole("button", { name: "Remove 1 January" }).click();
  await expect(toast(page)).toContainText("Separator removed.");
  await expect(separatorsCard(page)).toContainText("No separators: the list has no dividers.");
});

test("a duplicate separator is refused", async ({ page }) => {
  await page.goto("/settings");
  await field(page, "date").fill("2031-01-01");
  await separatorsCard(page).getByRole("button", { name: "Add separator" }).click();
  await expect(toast(page)).toContainText("There is already a separator on 1 January, every year.");
  await expect(separatorsCard(page).locator(".app-separator-list li")).toHaveCount(1);

  // an empty date is refused by the browser
  await separatorsCard(page).getByRole("button", { name: "Add separator" }).click();
  expect(await isValid(page.locator('wa-input[name="date"]'))).toBe(false);
});

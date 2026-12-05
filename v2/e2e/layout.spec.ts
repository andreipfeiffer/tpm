import { expect, field, test, TEST_EMAIL, toast } from "./fixtures.ts";

test("a success toast fades out by itself", async ({ page }) => {
  await page.goto("/projects/26/edit");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(toast(page)).toContainText("Project saved.");
  // it overlays the page instead of pushing it down
  await expect(toast(page)).toHaveCSS("position", "fixed");
  // hidden after 4 seconds, plus the fade
  await expect(toast(page)).toHaveCount(0, { timeout: 6000 });
});

test("an error toast stays until it is closed", async ({ page }) => {
  await page.goto("/settings");
  await field(page, "date").fill("2031-01-01");
  await page.getByRole("button", { name: "Add separator" }).click();
  await expect(toast(page)).toContainText("There is already a separator");

  await page.waitForTimeout(5000);
  await expect(toast(page)).toBeVisible();
  await toast(page).getByRole("button", { name: "Close" }).click();
  await expect(toast(page)).toHaveCount(0);
});

test("on a phone the header fits, with the account as an icon", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  const header = page.locator(".app-header");
  for (const name of ["Projects", "Clients", "Reports"]) {
    await expect(header.getByRole("link", { name, exact: true })).toBeVisible();
  }
  const account = header.getByRole("link", { name: "Settings" });
  await expect(account).toBeVisible();
  await expect(header.getByText(TEST_EMAIL)).toBeHidden();
  const overflows = await header.evaluate((h) => h.scrollWidth > h.clientWidth);
  expect(overflows).toBe(false);
  await account.click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("an unknown address shows the not-found page", async ({ page }) => {
  const res = await page.goto("/no/such/page");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to projects" }).click();
  await expect(page).toHaveURL(/\/projects$/);
});

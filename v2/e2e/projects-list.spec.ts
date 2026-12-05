import { formatYmd } from "../src/lib/dates.ts";
import { expect, sql, test } from "./fixtures.ts";

/** "YYYY-MM-DD", `days` calendar days from today. */
function daysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function addProject(name: string, deadline: string, days = 3) {
  await sql(
    "INSERT INTO projects (user_id, client_id, name, status, days, date_added, date_estimated, status_changed_at) VALUES (1, 1, ?, 'on hold', ?, '2024-01-01', ?, NOW())",
    [name, days, deadline],
  );
}

test("separator rows split the active list at the user's dates", async ({ page }) => {
  // seeded deadlines are spread over January–September 2027; this one falls before them
  await addProject("December job", "2026-12-20");
  await sql("INSERT INTO date_separators (user_id, month, day) VALUES (1, 5, 12)");
  await page.reload();

  const rows = page.locator(".app-table--projects tbody tr");
  const texts = await rows.evaluateAll((trs) =>
    trs.map((tr) => (tr.classList.contains("app-separator") ? `-- ${tr.textContent?.trim()}` : tr.querySelector(".app-title-link")?.textContent)),
  );
  expect(texts.filter((t) => t?.startsWith("--"))).toEqual(["-- from 01 January 2027", "-- from 12 May 2027"]);
  // the January separator comes right after the December project
  expect(texts[texts.indexOf("-- from 01 January 2027") - 1]).toBe("December job");
});

test("the deadline column shows the date with its year and how far it is", async ({ page }) => {
  const late = daysFromToday(-10);
  await addProject("Overdue job", late);
  await page.reload();

  const row = page.locator("tr", { hasText: "Overdue job" });
  const deadline = row.locator("td").nth(2);
  await expect(deadline).toContainText(formatYmd(late));
  await expect(deadline).toContainText("10 days ago");
  // late "on hold" projects are flagged in red
  await expect(deadline.locator(".app-urgency--late")).toBeVisible();

  // a seeded future deadline: Project 26 is due 10 Sep 2027 (shown with its year)
  await expect(page.locator("tr", { hasText: "Project 26" }).locator("td").nth(2)).toContainText("10 Sept 2027");
});

test("the work days column shows the estimate and the days left or late", async ({ page }) => {
  await addProject("Overdue job", daysFromToday(-10), 4);
  await page.reload();

  const late = page.locator("tr", { hasText: "Overdue job" }).locator(".app-cell-days");
  await expect(late).toContainText("4 estimated");
  await expect(late.locator(".app-urgency--late")).toHaveText(/^\d+ late$/);

  const ahead = page.locator("tr", { hasText: "Project 26" }).locator(".app-cell-days");
  await expect(ahead).toContainText("2 estimated");
  await expect(ahead).toContainText(/\d+ left/);
  await expect(page.getByRole("columnheader", { name: "Work days" })).toBeVisible();
});

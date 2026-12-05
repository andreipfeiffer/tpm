import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isYmd, monthRange, relativeDays, toMonthKey, workDaysLeft } from "../src/lib/dates.ts";
import { pageWindow, paginate } from "../src/lib/pagination.ts";
import { safeRedirectPath } from "../src/lib/flash.ts";
import { parseProjectForm } from "../src/lib/forms.ts";
import { describeSeparator, parseSeparatorForm, separatorBetween } from "../src/lib/separators.ts";

const TZ = "Europe/Bucharest";

describe("workDaysLeft", () => {
  // Wednesday 2026-12-02, 09:00 in Bucharest (07:00 UTC)
  const morning = new Date("2026-12-02T07:00:00Z");
  const afternoon = new Date("2026-12-02T13:00:00Z"); // 15:00 local

  it("counts weekdays up to and including the deadline", () => {
    assert.equal(workDaysLeft("2026-12-04", morning, TZ), 3); // Wed, Thu, Fri
  });
  it("skips weekends", () => {
    assert.equal(workDaysLeft("2026-12-07", morning, TZ), 4); // Wed, Thu, Fri, Mon
  });
  it("stops counting today after 14:00", () => {
    assert.equal(workDaysLeft("2026-12-04", afternoon, TZ), 2);
    assert.equal(workDaysLeft("2026-12-02", afternoon, TZ), 0);
  });
  it("goes negative for missed deadlines, weekdays only", () => {
    assert.equal(workDaysLeft("2026-11-27", morning, TZ), -3); // Mon, Tue, Wed since Fri
  });
});

describe("dates", () => {
  it("lists every month in a range, empty ones included", () => {
    assert.deepEqual(monthRange("2023-11", "2024-02"), ["2023-11", "2023-12", "2024-01", "2024-02"]);
  });
  it("groups an instant into the app time zone's month", () => {
    // 22:30 UTC on 31 January is already February in Bucharest
    assert.equal(toMonthKey(new Date("2024-01-31T22:30:00Z"), TZ), "2024-02");
    assert.equal(toMonthKey(new Date("2024-01-31T22:30:00Z"), "UTC"), "2024-01");
  });
  it("validates calendar dates", () => {
    assert.ok(isYmd("2024-02-29"));
    assert.ok(!isYmd("2023-02-29"));
    assert.ok(!isYmd("2024-2-01"));
  });
  it("describes relative days", () => {
    assert.equal(relativeDays(0), "today");
    assert.equal(relativeDays(3), "in 3 days");
    assert.equal(relativeDays(-45), "6 weeks ago");
    assert.equal(relativeDays(-800), "2 years ago");
  });
});

describe("pagination", () => {
  it("clamps the page into range", () => {
    assert.equal(paginate("99", 45, 20).page, 3);
    assert.equal(paginate("-1", 45, 20).page, 1);
    assert.equal(paginate("abc", 45, 20).page, 1);
  });
  it("reports the visible range", () => {
    const p = paginate("3", 45, 20);
    assert.deepEqual([p.offset, p.from, p.to, p.pageCount], [40, 41, 45, 3]);
    assert.deepEqual([paginate(undefined, 0, 20).from, paginate(undefined, 0, 20).pageCount], [0, 1]);
  });
  it("shows a window of page numbers with gaps", () => {
    assert.deepEqual(pageWindow(6, 20), [1, null, 4, 5, 6, 7, 8, null, 20]);
    assert.deepEqual(pageWindow(1, 3), [1, 2, 3]);
  });
});

describe("safeRedirectPath", () => {
  it("only allows local paths", () => {
    assert.equal(safeRedirectPath("/projects?page=2", "/"), "/projects?page=2");
    assert.equal(safeRedirectPath("//evil.example", "/"), "/");
    assert.equal(safeRedirectPath("https://evil.example", "/"), "/");
    assert.equal(safeRedirectPath("/\\evil.example", "/"), "/");
  });
});

describe("parseProjectForm", () => {
  it("accepts a valid form", () => {
    const { input, errors } = parseProjectForm(
      { name: " Logo ", clientName: "Acme", status: "started", days: "3", priceEstimated: "500", priceFinal: "", dateEstimated: "2026-12-20" },
      "2026-12-04",
    );
    assert.deepEqual(errors, {});
    assert.equal(input.name, "Logo");
    assert.equal(input.priceFinal, 0);
    assert.equal(input.dateAdded, "2026-12-04");
  });
  it("reports every invalid field", () => {
    const { errors } = parseProjectForm(
      { name: "", status: "done", days: "1.5", priceEstimated: "-3", dateEstimated: "2026-13-01" },
      "2026-12-04",
    );
    assert.deepEqual(Object.keys(errors).sort(), ["dateEstimated", "days", "name", "priceEstimated", "status"]);
  });
});

describe("date separators", () => {
  const yearly = (month: number, day: number) => ({ month, day, year: null });
  const once = (year: number, month: number, day: number) => ({ month, day, year });

  it("draws recurring separators in every year", () => {
    const seps = [yearly(1, 1), yearly(5, 12)];
    assert.equal(separatorBetween(seps, "2026-04-30", "2026-05-12"), "2026-05-12");
    assert.equal(separatorBetween(seps, "2026-12-20", "2027-01-05"), "2027-01-01");
    assert.equal(separatorBetween(seps, "2026-05-12", "2026-06-01"), null); // already passed
  });
  it("draws a single date only in its year", () => {
    const seps = [once(2027, 3, 15)];
    assert.equal(separatorBetween(seps, "2027-03-01", "2027-03-20"), "2027-03-15");
    assert.equal(separatorBetween(seps, "2026-03-01", "2026-03-20"), null);
  });
  it("picks the latest separator when several fall between two deadlines", () => {
    assert.equal(separatorBetween([yearly(1, 1), yearly(5, 12)], "2026-04-01", "2027-03-01"), "2027-01-01");
  });
  it("draws 29 February only in leap years", () => {
    assert.equal(separatorBetween([yearly(2, 29)], "2027-02-01", "2027-03-31"), null);
    assert.equal(separatorBetween([yearly(2, 29)], "2028-02-01", "2028-03-31"), "2028-02-29");
  });
  it("reads the settings form", () => {
    assert.deepEqual(parseSeparatorForm({ date: "2027-03-15", repeat: "yearly" }).separator, yearly(3, 15));
    assert.deepEqual(parseSeparatorForm({ date: "2027-03-15", repeat: "once" }).separator, once(2027, 3, 15));
    assert.equal(parseSeparatorForm({ date: "2027-02-30", repeat: "once" }).error, "Pick a date.");
    assert.ok(parseSeparatorForm({ date: "2027-03-15", repeat: "weekly" }).error);
  });
  it("describes separators", () => {
    assert.deepEqual(describeSeparator(yearly(2, 29)), { date: "29 February", repeat: "every year" });
    assert.deepEqual(describeSeparator(once(2027, 3, 15)), { date: "15 March 2027", repeat: "once" });
  });
});

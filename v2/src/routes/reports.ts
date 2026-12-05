import { Hono } from "hono";
import type { AppEnv } from "../auth/sessions.ts";
import { config } from "../config.ts";
import { paidProjects, totalsByClient, totalsByMonth, totalsByYear, unpaidFinished } from "../data/reports.ts";
import { toMonthKey, toYmd } from "../lib/dates.ts";
import { paginate } from "../lib/pagination.ts";
import { layout } from "../views/layout.ts";
import { clientsTab, isReportTab, monthDetailPage, monthTab, reportsPage, yearTab } from "../views/reports.ts";

const CLIENTS_PAGE_SIZE = 25;
const MONTH_PAGE_SIZE = 20;

export const reportRoutes = new Hono<AppEnv>();

reportRoutes.get("/", async (c) => {
  const user = c.get("user");
  const rawTab = c.req.query("tab");
  const tab = isReportTab(rawTab) ? rawTab : "month";
  // A few thousand rows at most: aggregating in JS keeps the month grouping in APP_TZ.
  const [paid, unpaid] = await Promise.all([paidProjects(user.id), unpaidFinished(user.id)]);
  const months = totalsByMonth(paid, config.timeZone);

  let body;
  if (tab === "month") {
    const years = [...new Set(months.map((m) => m.month.slice(0, 4)))];
    const requested = c.req.query("year") ?? "";
    const year = years.includes(requested) ? requested : (years.at(-1) ?? toYmd(new Date(), config.timeZone).slice(0, 4));
    body = monthTab({ months, year, years, currency: user.currency, unpaid });
  } else if (tab === "year") {
    body = yearTab(totalsByYear(months), user.currency, unpaid);
  } else {
    const all = totalsByClient(paid, tab === "client-income" ? "total" : "count");
    const page = paginate(c.req.query("page"), all.length, CLIENTS_PAGE_SIZE);
    body = clientsTab({ tab, all, rows: all.slice(page.offset, page.offset + page.pageSize), page, currency: user.currency });
  }

  return c.html(
    layout({ title: "Reports", user, nav: "reports", scripts: ["/vendor/chart.js", "/static/js/charts.js"], body: reportsPage(body) }),
  );
});

reportRoutes.get("/month/:month", async (c) => {
  const user = c.get("user");
  const month = c.req.param("month");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return c.notFound();
  const inMonth = (await paidProjects(user.id)).filter((p) => toMonthKey(p.paidAt, config.timeZone) === month);
  const page = paginate(c.req.query("page"), inMonth.length, MONTH_PAGE_SIZE);
  const total = inMonth.reduce((sum, p) => sum + p.price, 0);
  return c.html(
    layout({
      title: `Paid in ${month}`,
      user,
      nav: "reports",
      body: monthDetailPage({
        month,
        rows: inMonth.slice(page.offset, page.offset + page.pageSize),
        page,
        total,
        currency: user.currency,
        timeZone: config.timeZone,
      }),
    }),
  );
});

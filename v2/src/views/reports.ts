import { html, raw } from "hono/html";
import type { ClientTotal, MonthTotal, PaidProject, YearTotal } from "../data/reports.ts";
import { formatMonthKey } from "../lib/dates.ts";
import type { Page } from "../lib/pagination.ts";
import { emptyState, linkTabs, money, pageHeader, pager, urlWith, type Html } from "./components.ts";

export const REPORT_TABS = {
  month: "Income per month",
  year: "Income per year",
  "client-income": "Top clients by income",
  "client-projects": "Top clients by projects",
} as const;
export type ReportTab = keyof typeof REPORT_TABS;

export function isReportTab(value: unknown): value is ReportTab {
  return typeof value === "string" && Object.hasOwn(REPORT_TABS, value);
}

/** Chart config for public/js/charts.js, embedded as JSON (escaped so it can't close the script tag). */
function chartData(data: unknown): Html {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return html`<script type="application/json" id="chart-data">${raw(json)}</script>`;
}

function chartCard(title: string, data: unknown): Html {
  return html`<wa-card class="app-chart-card">
    <h2 slot="header" class="wa-heading-m">${title}</h2>
    <div class="app-chart"><canvas id="chart" aria-label="${title}" role="img"></canvas></div>
    ${chartData(data)}
  </wa-card>`;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function tabs(active: ReportTab): Html {
  return linkTabs(
    (Object.keys(REPORT_TABS) as ReportTab[]).map((t) => ({
      href: urlWith("/reports", { tab: t === "month" ? null : t }),
      label: REPORT_TABS[t],
      active: t === active,
    })),
    "Reports",
  );
}

function notes(unpaid: { count: number; total: number }, currency: string): Html {
  return html`<div class="wa-grid wa-gap-l app-notes">
    <wa-callout variant="neutral" size="s">
      <wa-icon slot="icon" name="circle-info"></wa-icon>
      Projects count in the month they were <b>paid</b>, at their final price (or the estimate when there is no final price).
    </wa-callout>
    ${unpaid.count
      ? html`<wa-callout variant="warning" size="s">
          <wa-icon slot="icon" name="hourglass-half"></wa-icon>
          <a href="/projects?status=finished">${unpaid.count} finished project(s)</a> not paid yet, worth ${money(unpaid.total, currency)}.
        </wa-callout>`
      : ""}
  </div>`;
}

export function monthTab(opts: {
  months: MonthTotal[];
  year: string;
  years: string[];
  currency: string;
  unpaid: { count: number; total: number };
}): Html {
  const { months, year, years, currency, unpaid } = opts;
  if (!months.length) return html`${tabs("month")}${emptyState('No reports yet: they need "paid" projects.')}`;
  // the chart compares the last 3 years month by month
  const chartYears = years.slice(-3);
  const series = chartYears.map((y) => ({
    label: y,
    data: MONTH_NAMES.map((_, i) => months.find((m) => m.month === `${y}-${String(i + 1).padStart(2, "0")}`)?.total ?? null),
  }));
  const yearMonths = months.filter((m) => m.month.startsWith(year)).reverse();
  const yearTotal = yearMonths.reduce((sum, m) => sum + m.total, 0);
  return html`
    ${tabs("month")}
    ${chartCard(`Monthly income, ${chartYears.join(" vs ")}`, { type: "line", labels: MONTH_NAMES, series, currency })}
    <section class="wa-stack wa-gap-m">
      <div class="wa-split">
        <h2 class="wa-heading-l">${year}</h2>
        <span>${money(yearTotal, currency)}</span>
      </div>
      <div class="app-table-wrap">
        <table class="app-table">
          <thead><tr><th>Month</th><th class="app-cell-num">Projects</th><th class="app-cell-num">Income</th></tr></thead>
          <tbody>
            ${yearMonths.map(
              (m) => html`<tr class="app-row">
                <td><b>${formatMonthKey(m.month)}</b></td>
                <td class="app-cell-num">${m.count ? html`<a href="/reports/month/${m.month}">${m.count} projects</a>` : html`<span class="wa-caption-s">none</span>`}</td>
                <td class="app-cell-num">${money(m.total, currency)}</td>
              </tr>`,
            )}
          </tbody>
        </table>
      </div>
      ${yearNav(years, year)}
    </section>
    ${notes(unpaid, currency)}
  `;
}

/** The month table is paginated one year per page; pages are labelled by year. */
function yearNav(years: string[], current: string): Html {
  const newestFirst = [...years].reverse();
  const i = newestFirst.indexOf(current);
  const newer = i > 0 ? newestFirst[i - 1] : null;
  const older = i < newestFirst.length - 1 ? newestFirst[i + 1] : null;
  return html`<nav class="app-pager wa-split" aria-label="Years">
    <span class="wa-caption-m">${years.length} years with income</span>
    <div class="wa-cluster wa-gap-2xs">
      ${newer ? html`<wa-button size="small" appearance="plain" href="/reports?year=${newer}"><wa-icon slot="start" name="chevron-left"></wa-icon>${newer}</wa-button>` : ""}
      ${newestFirst.map((y) =>
        y === current
          ? html`<wa-button size="small" variant="brand" appearance="filled" aria-current="page">${y}</wa-button>`
          : html`<wa-button size="small" appearance="plain" href="/reports?year=${y}">${y}</wa-button>`,
      )}
      ${older ? html`<wa-button size="small" appearance="plain" href="/reports?year=${older}">${older}<wa-icon slot="end" name="chevron-right"></wa-icon></wa-button>` : ""}
    </div>
  </nav>`;
}

export function yearTab(years: YearTotal[], currency: string, unpaid: { count: number; total: number }): Html {
  if (!years.length) return html`${tabs("year")}${emptyState('No reports yet: they need "paid" projects.')}`;
  return html`
    ${tabs("year")}
    ${chartCard("Yearly income", { type: "bar", labels: years.map((y) => y.year), series: [{ label: "Income", data: years.map((y) => y.total) }], currency })}
    <div class="app-table-wrap">
      <table class="app-table">
        <thead><tr><th>Year</th><th class="app-cell-num">Projects</th><th class="app-cell-num">Income</th><th class="app-cell-num">Average per project</th></tr></thead>
        <tbody>
          ${[...years].reverse().map(
            (y) => html`<tr class="app-row">
              <td><a href="/reports?year=${y.year}"><b>${y.year}</b></a></td>
              <td class="app-cell-num">${y.count}</td>
              <td class="app-cell-num">${money(y.total, currency)}</td>
              <td class="app-cell-num">${money(y.count ? Math.round(y.total / y.count) : 0, currency)}</td>
            </tr>`,
          )}
        </tbody>
      </table>
    </div>
    ${notes(unpaid, currency)}
  `;
}

export function clientsTab(opts: {
  tab: "client-income" | "client-projects";
  all: ClientTotal[];
  rows: ClientTotal[];
  page: Page;
  currency: string;
}): Html {
  const { tab, all, rows, page, currency } = opts;
  if (!all.length) return html`${tabs(tab)}${emptyState('No reports yet: they need "paid" projects with a client.')}`;
  const byIncome = tab === "client-income";
  const top = all.slice(0, 10);
  return html`
    ${tabs(tab)}
    ${chartCard(byIncome ? "Top 10 clients by income" : "Top 10 clients by paid projects", {
      type: "hbar",
      labels: top.map((c) => c.name),
      series: [{ label: byIncome ? "Income" : "Projects", data: top.map((c) => (byIncome ? c.total : c.count)) }],
      currency: byIncome ? currency : null,
    })}
    <div class="app-table-wrap">
      <table class="app-table">
        <thead><tr><th class="app-col-rank">#</th><th>Client</th><th class="app-cell-num">Paid projects</th><th class="app-cell-num">Income</th></tr></thead>
        <tbody>
          ${rows.map(
            (c, i) => html`<tr class="app-row">
              <td class="app-col-rank wa-caption-m">${page.offset + i + 1}</td>
              <td><a href="/clients/${c.clientId}" class="app-title-link">${c.name}</a></td>
              <td class="app-cell-num">${c.count}</td>
              <td class="app-cell-num">${money(c.total, currency)}</td>
            </tr>`,
          )}
        </tbody>
      </table>
    </div>
    ${pager(page, (p) => urlWith("/reports", { tab, page: p }), "Clients pages", "clients")}
  `;
}

export function reportsPage(body: Html): Html {
  return html`${pageHeader("Reports")}${body}`;
}

export function monthDetailPage(opts: { month: string; rows: PaidProject[]; page: Page; total: number; currency: string; timeZone: string }): Html {
  const { month, rows, page, total, currency, timeZone } = opts;
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone, day: "2-digit", month: "short" });
  return html`
    ${pageHeader(`Paid in ${formatMonthKey(month)}`, "", html`${page.total} projects, ${money(total, currency)}`, [
      { label: "Reports", href: "/reports" },
      { label: month.slice(0, 4), href: `/reports?year=${month.slice(0, 4)}` },
      { label: formatMonthKey(month).split(" ")[0] ?? month },
    ])}
    ${rows.length
      ? html`<div class="app-table-wrap">
          <table class="app-table">
            <thead><tr><th>Project</th><th>Client</th><th>Paid on</th><th class="app-cell-num">Value</th></tr></thead>
            <tbody>
              ${rows.map(
                (p) => html`<tr class="app-row">
                  <td><a href="/projects/${p.id}" class="app-title-link">${p.name}</a></td>
                  <td>${p.clientId ? html`<a href="/clients/${p.clientId}">${p.clientName}</a>` : html`<span class="wa-caption-s">no client</span>`}</td>
                  <td>${fmt.format(p.paidAt)}</td>
                  <td class="app-cell-num">${money(p.price, currency)}</td>
                </tr>`,
              )}
            </tbody>
          </table>
        </div>
        ${pager(page, (n) => urlWith(`/reports/month/${month}`, { page: n }), "Projects pages", "projects")}`
      : emptyState("No projects were paid this month.")}
  `;
}

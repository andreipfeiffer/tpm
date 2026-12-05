// Income reports. Same rules as v1:
// - only projects whose current status is "paid" (and not deleted) count;
// - a project counts in the month of its latest "paid" status change;
// - its value is the final price, or the estimated price when no final price was set.
import { and, eq, isNull, max, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { clients, projects, projectStatusLog } from "../db/schema.ts";
import { monthRange, toMonthKey } from "../lib/dates.ts";

export type PaidProject = {
  id: number;
  name: string;
  clientId: number | null;
  clientName: string | null;
  price: number;
  paidAt: Date;
};

export type MonthTotal = { month: string; count: number; total: number };
export type YearTotal = { year: string; count: number; total: number };
export type ClientTotal = { clientId: number; name: string; count: number; total: number };

export function projectValue(p: { priceFinal: number; priceEstimated: number }): number {
  return p.priceFinal || p.priceEstimated;
}

export async function paidProjects(userId: number): Promise<PaidProject[]> {
  const paidAt = max(projectStatusLog.changedAt);
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      clientId: projects.clientId,
      clientName: clients.name,
      priceFinal: projects.priceFinal,
      priceEstimated: projects.priceEstimated,
      paidAt,
    })
    .from(projects)
    .innerJoin(
      projectStatusLog,
      and(eq(projectStatusLog.projectId, projects.id), eq(projectStatusLog.status, "paid")),
    )
    .leftJoin(clients, eq(clients.id, projects.clientId))
    .where(and(eq(projects.userId, userId), isNull(projects.deletedAt), eq(projects.status, "paid")))
    .groupBy(projects.id, clients.name)
    .orderBy(sql`${paidAt} DESC`, projects.id);
  return rows.flatMap((r) =>
    r.paidAt
      ? [{ id: r.id, name: r.name, clientId: r.clientId, clientName: r.clientName, price: projectValue(r), paidAt: r.paidAt }]
      : [],
  );
}

/** Totals per month, from the first paid month to the last, empty months included. */
export function totalsByMonth(paid: PaidProject[], timeZone: string): MonthTotal[] {
  if (paid.length === 0) return [];
  const byMonth = new Map<string, MonthTotal>();
  for (const p of paid) {
    const month = toMonthKey(p.paidAt, timeZone);
    const entry = byMonth.get(month) ?? { month, count: 0, total: 0 };
    entry.count += 1;
    entry.total += p.price;
    byMonth.set(month, entry);
  }
  const months = [...byMonth.keys()].sort();
  return monthRange(months[0]!, months.at(-1)!).map((m) => byMonth.get(m) ?? { month: m, count: 0, total: 0 });
}

export function totalsByYear(months: MonthTotal[]): YearTotal[] {
  const byYear = new Map<string, YearTotal>();
  for (const m of months) {
    const year = m.month.slice(0, 4);
    const entry = byYear.get(year) ?? { year, count: 0, total: 0 };
    entry.count += m.count;
    entry.total += m.total;
    byYear.set(year, entry);
  }
  return [...byYear.values()].sort((a, b) => a.year.localeCompare(b.year));
}

/** Clients ranked by income or by number of projects (projects without a client are left out). */
export function totalsByClient(paid: PaidProject[], sortBy: "total" | "count"): ClientTotal[] {
  const byClient = new Map<number, ClientTotal>();
  for (const p of paid) {
    if (p.clientId === null) continue;
    const entry = byClient.get(p.clientId) ?? { clientId: p.clientId, name: p.clientName ?? "", count: 0, total: 0 };
    entry.count += 1;
    entry.total += p.price;
    byClient.set(p.clientId, entry);
  }
  const other = sortBy === "total" ? "count" : "total";
  return [...byClient.values()].sort(
    (a, b) => b[sortBy] - a[sortBy] || b[other] - a[other] || a.name.localeCompare(b.name),
  );
}

/** Finished but not yet paid: the money still to come in. */
export async function unpaidFinished(userId: number): Promise<{ count: number; total: number }> {
  const [row] = await db
    .select({
      count: sql<number>`COUNT(*)`.mapWith(Number),
      total: sql<number>`COALESCE(SUM(IF(${projects.priceFinal} > 0, ${projects.priceFinal}, ${projects.priceEstimated})), 0)`.mapWith(Number),
    })
    .from(projects)
    .where(and(eq(projects.userId, userId), isNull(projects.deletedAt), eq(projects.status, "finished")));
  return row ?? { count: 0, total: 0 };
}

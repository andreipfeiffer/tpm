// Date separators: lines in the deadline-sorted project list ("from 1 January 2027").
// A separator is either recurring (every year on month/day, year = null) or a single date.
import { isYmd } from "./dates.ts";

export type Separator = { month: number; day: number; year: number | null };

/** New and migrated users start with a yearly separator on 1 January. */
export const DEFAULT_SEPARATORS: Separator[] = [{ month: 1, day: 1, year: null }];

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of a separator in a given year, or null if that day doesn't exist (29 Feb). */
function onYear(s: Separator, year: number): string | null {
  const ymd = `${year}-${pad(s.month)}-${pad(s.day)}`;
  return isYmd(ymd) ? ymd : null;
}

/**
 * The separator to draw between two consecutive deadlines (prev < next), or null.
 * When several fall in between, the latest one wins: rows below it are "from" that date.
 */
export function separatorBetween(separators: Separator[], prev: string | null, next: string): string | null {
  if (!prev || next <= prev) return null;
  let found: string | null = null;
  const firstYear = Number(prev.slice(0, 4));
  const lastYear = Number(next.slice(0, 4));
  for (const s of separators) {
    const years = s.year === null ? range(firstYear, lastYear) : [s.year];
    for (const year of years) {
      const boundary = onYear(s, year);
      if (boundary && boundary > prev && boundary <= next && (!found || boundary > found)) found = boundary;
    }
  }
  return found;
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let y = from; y <= to; y += 1) out.push(y);
  return out;
}

/**
 * Reads the settings form: a date plus "yearly" or "once".
 * Recurring separators only keep month and day; 29 February is allowed (drawn in leap years).
 */
export function parseSeparatorForm(body: Record<string, unknown>): { separator: Separator | null; error: string | null } {
  const date = typeof body.date === "string" ? body.date.trim() : "";
  const repeat = body.repeat === "once" ? "once" : body.repeat === "yearly" ? "yearly" : null;
  if (!isYmd(date)) return { separator: null, error: "Pick a date." };
  if (!repeat) return { separator: null, error: "Choose every year or only once." };
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return { separator: { month: m, day: d, year: repeat === "once" ? y : null }, error: null };
}

/** "1 January, every year" or "15 March 2027", for the settings page. */
export function describeSeparator(s: Separator): { date: string; repeat: string } {
  // 2024 is a leap year, so 29 February formats too
  const date = new Date(Date.UTC(s.year ?? 2024, s.month - 1, s.day));
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: s.year === null ? undefined : "numeric" });
  return { date: fmt.format(date), repeat: s.year === null ? "every year" : "once" };
}

/** Same day (and same year, for single dates). */
export function sameSeparator(a: Separator, b: Separator): boolean {
  return a.month === b.month && a.day === b.day && a.year === b.year;
}

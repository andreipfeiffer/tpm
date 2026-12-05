// Date helpers that work in the app's time zone (APP_TZ), without a date library.
// Calendar dates ("YYYY-MM-DD") are plain strings; instants are Date objects (UTC).

const DAY_MS = 86_400_000;

function parts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** Calendar date ("YYYY-MM-DD") of an instant in the given time zone. */
export function toYmd(date: Date, timeZone: string): string {
  return parts(date, timeZone).ymd;
}

/** "YYYY-MM" of an instant in the given time zone. */
export function toMonthKey(date: Date, timeZone: string): string {
  return toYmd(date, timeZone).slice(0, 7);
}

function ymdToUtc(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function isWeekend(utcMs: number): boolean {
  const day = new Date(utcMs).getUTCDay();
  return day === 0 || day === 6;
}

/** Whole calendar days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((ymdToUtc(b) - ymdToUtc(a)) / DAY_MS);
}

/**
 * Working days (Mon-Fri) left until a deadline, the deadline day included.
 * Today counts only until 14:00 (after that the day is considered spent), as in v1.
 * A missed deadline gives a negative number of working days.
 */
export function workDaysLeft(deadline: string, now: Date, timeZone: string): number {
  const { ymd: today, hour } = parts(now, timeZone);
  const start = ymdToUtc(today);
  const end = ymdToUtc(deadline);
  let count = 0;
  if (end >= start) {
    for (let t = start; t <= end; t += DAY_MS) {
      if (isWeekend(t)) continue;
      if (t === start && hour >= 14) continue;
      count += 1;
    }
    return count;
  }
  for (let t = end + DAY_MS; t <= start; t += DAY_MS) {
    if (!isWeekend(t)) count -= 1;
  }
  return count;
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "in 3 days", "2 months ago", "today". */
export function relativeDays(days: number): string {
  const abs = Math.abs(days);
  if (abs < 14) return relative.format(days, "day");
  if (abs < 60) return relative.format(Math.round(days / 7), "week");
  if (abs < 730) return relative.format(Math.round(days / 30.44), "month");
  return relative.format(Math.round(days / 365.25), "year");
}

/** short: "09 Aug 2024", long: "09 August 2024" */
export function formatYmd(ymd: string, style: "short" | "long" = "short"): string {
  const date = new Date(ymdToUtc(ymd));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: style === "long" ? "long" : "short",
    year: "numeric",
  }).format(date);
}

export function formatMonthKey(month: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(ymdToUtc(`${month}-01`)),
  );
}

export function isYmd(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = ymdToUtc(value);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value;
}

/** Months from first to last ("YYYY-MM"), both included, so empty months show up too. */
export function monthRange(first: string, last: string): string[] {
  const out: string[] = [];
  let [y, m] = first.split("-").map(Number) as [number, number];
  const [ly, lm] = last.split("-").map(Number) as [number, number];
  while (y < ly || (y === ly && m <= lm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

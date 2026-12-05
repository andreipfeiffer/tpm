export type Page = {
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
  offset: number;
  from: number;
  to: number;
};

/** Reads ?page=N (1-based) and clamps it to the available pages. */
export function paginate(rawPage: string | undefined, total: number, pageSize: number): Page {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const requested = Number.parseInt(rawPage ?? "1", 10);
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), pageCount) : 1;
  const offset = (page - 1) * pageSize;
  return {
    page,
    pageSize,
    total,
    pageCount,
    offset,
    from: total === 0 ? 0 : offset + 1,
    to: Math.min(offset + pageSize, total),
  };
}

/** Page numbers to show, with null for a gap: 1 … 4 5 [6] 7 8 … 20 */
export function pageWindow(page: number, pageCount: number, radius = 2): (number | null)[] {
  const pages: (number | null)[] = [];
  for (let p = 1; p <= pageCount; p += 1) {
    if (p === 1 || p === pageCount || Math.abs(p - page) <= radius) {
      pages.push(p);
    } else if (pages.at(-1) !== null) {
      pages.push(null);
    }
  }
  return pages;
}

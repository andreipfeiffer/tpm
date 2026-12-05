import { html } from "hono/html";
import { pageWindow, type Page } from "../lib/pagination.ts";
import type { Status } from "../lib/statuses.ts";

export type Html = ReturnType<typeof html>;

/** Builds "/path?a=1&page=2", dropping empty values. */
export function urlWith(path: string, params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Server-rendered pager. Plain links, so every page has its own URL
 * (back button, bookmarks and "open in new tab" all work).
 */
export function pager(
  page: Page,
  hrefFor: (page: number) => string,
  label = "Pagination",
  noun = "items",
): Html {
  if (page.total === 0) return html``;
  const summary = html`<span class="wa-caption-m">Showing ${page.from}–${page.to} of ${page.total} ${noun}</span>`;
  if (page.pageCount <= 1) return html`<div class="app-pager">${summary}</div>`;
  const prev = page.page > 1 ? hrefFor(page.page - 1) : null;
  const next = page.page < page.pageCount ? hrefFor(page.page + 1) : null;
  return html`<nav class="app-pager wa-split" aria-label="${label}">
    ${summary}
    <div class="wa-cluster wa-gap-2xs">
      ${prev
        ? html`<wa-button size="small" appearance="plain" href="${prev}" rel="prev"><wa-icon name="chevron-left" label="Previous page"></wa-icon></wa-button>`
        : html`<wa-button size="small" appearance="plain" disabled><wa-icon name="chevron-left" label="Previous page"></wa-icon></wa-button>`}
      ${pageWindow(page.page, page.pageCount).map((p) =>
        p === null
          ? html`<span class="app-pager__gap">…</span>`
          : p === page.page
            ? html`<wa-button size="small" variant="brand" appearance="filled" aria-current="page">${p}</wa-button>`
            : html`<wa-button size="small" appearance="plain" href="${hrefFor(p)}">${p}</wa-button>`,
      )}
      ${next
        ? html`<wa-button size="small" appearance="plain" href="${next}" rel="next"><wa-icon name="chevron-right" label="Next page"></wa-icon></wa-button>`
        : html`<wa-button size="small" appearance="plain" disabled><wa-icon name="chevron-right" label="Next page"></wa-icon></wa-button>`}
    </div>
  </nav>`;
}

/** onMobile: "hide" drops the tab on small screens (unless it is the current one), "no-count" drops its count. */
export type Tab = { href: string; label: string; count?: number; active: boolean; onMobile?: "hide" | "no-count" };

/** Tabs that are links (each tab is its own URL), styled like a segmented control. */
export function linkTabs(tabs: Tab[], label: string): Html {
  return html`<nav class="app-tabs" aria-label="${label}">
    ${tabs.map((t) => {
      const classes = ["app-tabs__tab", t.active ? "is-active" : "", t.onMobile === "hide" && !t.active ? "app-desktop-only" : ""].filter(Boolean).join(" ");
      const count =
        t.count === undefined
          ? ""
          : html` <wa-badge class="${t.onMobile === "no-count" ? "app-desktop-only" : ""}" variant="${t.active ? "brand" : "neutral"}" appearance="filled" pill>${t.count}</wa-badge>`;
      return html`<a class="${classes}" href="${t.href}" ${t.active ? html`aria-current="page"` : ""}>${t.label}${count}</a>`;
    })}
  </nav>`;
}

// started and almost done are recoloured in app.css to match the row bar (v1's colours);
// finished is blue so it doesn't look like either of those greens
export const STATUS_VARIANT: Record<Status, "neutral" | "brand" | "warning" | "success" | "danger"> = {
  "on hold": "neutral",
  started: "success",
  "almost done": "success",
  finished: "brand",
  paid: "success",
  cancelled: "danger",
};

export function statusTag(status: Status): Html {
  return html`<wa-tag size="xs" pill data-status="${status}" variant="${STATUS_VARIANT[status]}" appearance="${status === "paid" ? "accent" : "filled-outlined"}" class="app-status">${status}</wa-tag>`;
}

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function money(amount: number, currency: string): Html {
  return html`<span class="app-money"><b>${numberFormat.format(amount)}</b> <span class="wa-caption-s">${currency}</span></span>`;
}

/** A breadcrumb step; the last one is the current page and has no link. */
export type Crumb = { label: string; href?: string };

/** "Projects › Logo › Edit", shown under the title on sub-pages. */
export function breadcrumbs(crumbs: Crumb[]): Html {
  return html`<nav aria-label="Breadcrumb">
    <ol class="app-breadcrumbs">
      ${crumbs.map((c, i) =>
        c.href && i < crumbs.length - 1
          ? html`<li><a href="${c.href}">${c.label}</a></li>`
          : html`<li><span aria-current="page">${c.label}</span></li>`,
      )}
    </ol>
  </nav>`;
}

export function pageHeader(title: string, actions: Html | string = "", subtitle: Html | string = "", crumbs: Crumb[] = []): Html {
  return html`<header class="app-page-header wa-split">
    <div class="wa-stack wa-gap-2xs">
      <h1 class="wa-heading-2xl">${title}</h1>
      ${crumbs.length ? breadcrumbs(crumbs) : ""}
      ${subtitle ? html`<p class="wa-caption-m">${subtitle}</p>` : ""}
    </div>
    ${actions ? html`<div class="wa-cluster wa-gap-xs">${actions}</div>` : ""}
  </header>`;
}

export function emptyState(message: string, action: Html | string = ""): Html {
  return html`<div class="app-empty wa-stack wa-align-items-center wa-gap-m">
    <wa-icon name="folder-open" class="app-empty__icon"></wa-icon>
    <p>${message}</p>
    ${action}
  </div>`;
}

/** Hidden field carrying where to go back to after a form post. */
export function backField(path: string): Html {
  return html`<input type="hidden" name="back" value="${path}">`;
}

/** Confirmation dialog posting to `action`; open it with data-dialog="open <id>". */
export function confirmDelete(id: string, action: string, what: string, back: string, extra: Html | string = ""): Html {
  // The buttons sit inside the form: wa-button has no `form` attribute to submit a form from outside.
  return html`<wa-dialog id="${id}" label="Delete ${what}?">
      <form method="post" action="${action}" class="wa-stack wa-gap-l">
        ${backField(back)}
        <p>This removes <b>${what}</b> from your lists. ${extra}</p>
        <div class="wa-cluster wa-gap-xs app-dialog-actions">
          <wa-button appearance="plain" data-dialog="close">Cancel</wa-button>
          <wa-button variant="danger" type="submit">Delete</wa-button>
        </div>
      </form>
    </wa-dialog>`;
}

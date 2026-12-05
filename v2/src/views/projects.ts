import { html } from "hono/html";
import type { ProjectDetail, ProjectFilter, ProjectListRow } from "../data/projects.ts";
import { daysBetween, formatYmd, relativeDays, toYmd, workDaysLeft } from "../lib/dates.ts";
import type { FieldErrors } from "../lib/forms.ts";
import type { Page } from "../lib/pagination.ts";
import { STATUSES, isActiveStatus, type Status } from "../lib/statuses.ts";
import type { ProjectInput } from "../data/projects.ts";
import { projectValue } from "../data/reports.ts";
import { separatorBetween, type Separator } from "../lib/separators.ts";
import {
  emptyState,
  linkTabs,
  money,
  pageHeader,
  pager,
  statusTag,
  urlWith,
  type Html,
} from "./components.ts";

export type Clock = { now: Date; timeZone: string };

export const FILTER_LABELS: Record<ProjectFilter, string> = {
  active: "Active",
  "on hold": "On hold",
  started: "Started",
  "almost done": "Almost done",
  finished: "Finished",
  paid: "Paid",
  cancelled: "Cancelled",
};

type Urgency = "late" | "soon" | null;

/** Deadline / status-date facts for one row, plus the v1 warning rules. */
export function projectTiming(p: Pick<ProjectListRow, "status" | "dateEstimated" | "days" | "statusChangedAt">, clock: Clock) {
  const today = toYmd(clock.now, clock.timeZone);
  if (isActiveStatus(p.status)) {
    if (!p.dateEstimated) return { kind: "deadline" as const, date: null, relative: "no deadline", left: null, urgency: null };
    const left = workDaysLeft(p.dateEstimated, clock.now, clock.timeZone);
    // Projects already in progress get their own colours, so only "on hold" is flagged (as in v1).
    let urgency: Urgency = null;
    if (p.status === "on hold") {
      if (left < 0) urgency = "late";
      else if (left <= p.days) urgency = "soon";
    }
    return {
      kind: "deadline" as const,
      date: p.dateEstimated,
      relative: relativeDays(daysBetween(today, p.dateEstimated)),
      left,
      urgency,
    };
  }
  const changed = toYmd(p.statusChangedAt, clock.timeZone);
  const passed = daysBetween(changed, today);
  let urgency: Urgency = null;
  // finished but not paid for a while
  if (p.status === "finished") {
    if (passed > 30) urgency = "late";
    else if (passed > 7) urgency = "soon";
  }
  return { kind: "changed" as const, date: changed, relative: relativeDays(-passed), left: null, urgency };
}

export function statusForm(p: { id: number; status: Status }, back: string): Html {
  return html`<form method="post" action="/projects/${p.id}/status" class="app-status-form" data-status-form>
    <input type="hidden" name="back" value="${back}">
    <wa-select name="status" size="s" value="${p.status}" aria-label="Status of the project">
      ${STATUSES.map((s) => html`<wa-option value="${s}">${s}</wa-option>`)}
    </wa-select>
  </form>`;
}

function deleteButton(p: { id: number; name: string }, back: string): Html {
  return html`<wa-button class="app-btn-danger" appearance="plain" size="small" data-delete-action="/projects/${p.id}/delete" data-delete-name="${p.name}" data-delete-back="${back}">
    <wa-icon name="trash-can" label="Delete ${p.name}"></wa-icon>
  </wa-button>`;
}

export function projectRows(rows: ProjectListRow[], clock: Clock, currency: string, back: string, opts: { timing?: boolean; separators?: Separator[]; prevDeadline?: string | null; showClient?: boolean } = {}): Html {
  // timing: show the Deadline and Work days columns (v1 hid them on the finished, paid and cancelled tabs)
  const timing = opts.timing ?? true;
  // the last deadline of the previous page, so a page can open with a separator
  let prevDeadline: string | null = opts.prevDeadline ?? null;
  return html`${rows.map((p) => {
    const t = projectTiming(p, clock);
    let separator: Html | string = "";
    if (opts.separators && t.date) {
      const boundary = separatorBetween(opts.separators, prevDeadline, t.date);
      if (boundary) {
        separator = html`<tr class="app-separator"><td colspan="${timing ? 6 : 4}"><span>from ${formatYmd(boundary, "long")}</span></td></tr>`;
      }
      prevDeadline = t.date;
    }
    return html`${separator}<tr class="app-row app-row--${p.status.replace(" ", "-")}${t.urgency ? ` is-${t.urgency}` : ""}">
      <td class="app-cell-title">
        <div class="app-truncate"><a href="/projects/${p.id}" class="app-title-link" title="${p.name}">${p.name}</a></div>
        ${opts.showClient !== false
          ? html`<div class="wa-caption-s app-truncate app-row-client" title="${p.clientId ? p.clientName : ""}">${p.clientId ? p.clientName : "no client"}</div>`
          : ""}
      </td>
      <td>
        <div>${statusTag(p.status)}</div>
        ${t.kind === "changed" ? html`<div class="wa-caption-s app-status-date">${formatYmd(t.date)}</div>` : ""}
      </td>
      ${timing
        ? html`<td class="app-cell-nowrap">
              ${t.kind === "deadline"
                ? html`${t.date ? html`<div>${formatYmd(t.date)}</div>` : ""}
                    <div class="wa-caption-s ${t.urgency ? `app-urgency--${t.urgency}` : ""}">${t.relative}</div>`
                : ""}
            </td>
            <td class="app-cell-days">
              ${p.days && t.kind === "deadline" ? html`<div>${p.days} estimated</div>` : ""}
              ${t.left !== null
                ? html`<div class="wa-caption-s ${t.urgency ? `app-urgency--${t.urgency}` : ""}">${t.left >= 0 ? `${t.left} left` : `${-t.left} late`}</div>`
                : ""}
            </td>`
        : ""}
      <td class="app-cell-num app-cell-price">${money(projectValue(p), currency)}</td>
      <td class="app-cell-actions">
        <div class="wa-cluster wa-gap-3xs">
          <wa-button appearance="plain" size="small" href="/projects/${p.id}/edit"><wa-icon name="pen" label="Edit ${p.name}"></wa-icon></wa-button>
          ${deleteButton(p, back)}
        </div>
      </td>
    </tr>`;
  })}`;
}

export function projectTable(body: Html, filter: ProjectFilter | "client"): Html {
  return html`<div class="app-table-wrap">
    <table class="app-table app-table--projects${hasTiming(filter) ? " app-table--timing" : ""}">
      <thead>
        <tr>
          <th class="app-cell-title">Project</th>
          <th class="app-col-status">Status</th>
          ${hasTiming(filter) ? html`<th class="app-col-deadline">Deadline</th><th class="app-col-days app-cell-days">Work days</th>` : ""}
          <th class="app-col-price app-cell-num">Price</th>
          <th class="app-col-actions"><span class="wa-visually-hidden">Actions</span></th>
        </tr>
      </thead>
      <tbody>${body}</tbody>
    </table>
  </div>`;
}

/** Deadline and Work days columns: on active tabs and a client's (mixed) list, as in v1. */
export function hasTiming(filter: ProjectFilter | "client"): boolean {
  return filter === "client" || filter === "active" || isActiveStatus(filter);
}

/** One dialog for every delete button on the page; app.js fills in the project. */
export function deleteDialog(): Html {
  return html`<wa-dialog id="delete-dialog" label="Delete project?">
    <form method="post" class="wa-stack wa-gap-l" data-delete-form>
      <input type="hidden" name="back" value="">
      <p>Delete <b data-delete-label></b>? It disappears from lists and reports.</p>
      <div class="wa-cluster wa-gap-xs app-dialog-actions">
        <wa-button appearance="plain" data-dialog="close">Cancel</wa-button>
        <wa-button variant="danger" type="submit">Delete</wa-button>
      </div>
    </form>
  </wa-dialog>`;
}

export function projectsListPage(opts: {
  filter: ProjectFilter;
  counts: Record<ProjectFilter, number>;
  rows: ProjectListRow[];
  page: Page;
  clock: Clock;
  currency: string;
  back: string;
  separators: Separator[];
  prevDeadline: string | null;
}): Html {
  const { filter, counts, rows, page, clock, currency, back, separators, prevDeadline } = opts;
  const tabs = (Object.keys(FILTER_LABELS) as ProjectFilter[]).map((f) => ({
    href: urlWith("/projects", { status: f === "active" ? null : f }),
    label: FILTER_LABELS[f],
    count: counts[f],
    active: f === filter,
    // small screens, as in v1: no tab per active status, and only the Active tab keeps its count
    onMobile: f === "active" ? undefined : isActiveStatus(f) ? ("hide" as const) : ("no-count" as const),
  }));
  const sortedByDeadline = filter === "active" || isActiveStatus(filter);
  return html`
    ${pageHeader("Projects", html`<wa-button variant="brand" href="/projects/new"><wa-icon slot="start" name="plus"></wa-icon>New project</wa-button>`)}
    ${linkTabs(tabs, "Filter projects by status")}
    ${rows.length
      ? html`${projectTable(projectRows(rows, clock, currency, back, sortedByDeadline ? { separators, prevDeadline } : { timing: false }), filter)}
        ${pager(page, (p) => urlWith("/projects", { status: filter === "active" ? null : filter, page: p }), "Projects pages", "projects")}`
      : emptyState(
          filter === "active" ? "No active projects. Time for a new one?" : `No ${FILTER_LABELS[filter].toLowerCase()} projects.`,
          filter === "active" ? html`<wa-button variant="brand" href="/projects/new">New project</wa-button>` : "",
        )}
    ${deleteDialog()}
  `;
}

export function projectDetailPage(opts: {
  project: ProjectDetail;
  history: { status: Status; changedAt: Date }[];
  clock: Clock;
  currency: string;
}): Html {
  const { project: p, history, clock, currency } = opts;
  const t = projectTiming(p, clock);
  const back = `/projects/${p.id}`;
  const fmtDateTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: clock.timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  return html`
    ${pageHeader(
      p.name,
      html`<wa-button href="/projects/${p.id}/edit" variant="brand"><wa-icon slot="start" name="pen"></wa-icon>Edit</wa-button>
        ${deleteButton(p, "/projects")}`,
      "",
      [{ label: "Projects", href: "/projects" }, { label: p.name }],
    )}
    <div class="app-detail wa-grid wa-gap-xl">
      <wa-card>
        <dl class="app-dl">
          <dt>Status</dt><dd>${statusForm(p, back)}</dd>
          <dt>Client</dt><dd>${p.clientId ? html`<a href="/clients/${p.clientId}">${p.clientName}</a>` : "No client"}</dd>
          <dt>Deadline</dt><dd>${p.dateEstimated ? html`${formatYmd(p.dateEstimated, "long")} <span class="wa-caption-s">(${t.kind === "deadline" ? t.relative : "done"})</span>` : "No deadline"}</dd>
          ${t.left !== null ? html`<dt>Work days left</dt><dd class="${t.urgency ? `app-urgency--${t.urgency}` : ""}">${t.left}</dd>` : ""}
          <dt>Estimated work</dt><dd>${p.days ? `${p.days} days` : "–"}</dd>
          <dt>Estimated price</dt><dd>${money(p.priceEstimated, currency)}</dd>
          <dt>Final price</dt><dd>${p.priceFinal ? money(p.priceFinal, currency) : "–"}</dd>
          <dt>Added</dt><dd>${formatYmd(p.dateAdded, "long")}</dd>
        </dl>
        ${p.description ? html`<div class="app-description">${p.description}</div>` : ""}
      </wa-card>
      <wa-card class="app-history-card">
        <h2 slot="header" class="wa-heading-m">Status history</h2>
        ${history.length
          ? html`<ol class="app-timeline">
              ${history.map((h) => html`<li>${statusTag(h.status)} <span class="wa-caption-s">${fmtDateTime.format(h.changedAt)}</span></li>`)}
            </ol>`
          : html`<p class="wa-caption-m">No status changes recorded.</p>`}
      </wa-card>
    </div>
    ${deleteDialog()}
  `;
}

export type ProjectFormValues = ProjectInput & { id: number | null };

function fieldError(errors: FieldErrors, key: keyof ProjectInput): Html | string {
  return errors[key] ? html`<span slot="hint" class="app-field-error">${errors[key]}</span>` : "";
}

export function projectFormPage(values: ProjectFormValues, errors: FieldErrors, currency: string): Html {
  const isNew = values.id === null;
  const action = isNew ? "/projects" : `/projects/${values.id}`;
  const hasErrors = Object.keys(errors).length > 0;
  return html`
    ${pageHeader(
      isNew ? "New project" : `Edit ${values.name}`,
      html`<wa-button appearance="plain" href="${isNew ? "/projects" : `/projects/${values.id}`}">Cancel</wa-button>`,
      "",
      isNew
        ? [{ label: "Projects", href: "/projects" }, { label: "New project" }]
        : [{ label: "Projects", href: "/projects" }, { label: values.name, href: `/projects/${values.id}` }, { label: "Edit" }],
    )}
    <wa-card>
      <form method="post" action="${action}" class="wa-stack wa-gap-l" novalidate>
        ${hasErrors ? html`<wa-callout variant="danger" size="s"><wa-icon slot="icon" name="triangle-exclamation"></wa-icon>Please fix the fields marked below.</wa-callout>` : ""}
        <div class="app-project-form">
          <wa-input class="app-span-4" size="large" name="name" label="Project name" value="${values.name}" required maxlength="255" ${errors.name ? html`with-hint` : ""}>${fieldError(errors, "name")}</wa-input>
          <div class="app-client-field app-span-2" data-client-search>
            <wa-input size="large" name="clientName" label="Client" value="${values.clientName}" autocomplete="off" with-clear hint="Leave empty for no client."></wa-input>
            <div class="app-suggestions" role="listbox" hidden data-suggestions></div>
          </div>
          <wa-select class="app-span-2" name="status" label="Status" value="${values.status}">
            ${STATUSES.map((s) => html`<wa-option value="${s}">${s}</wa-option>`)}
          </wa-select>
          <wa-input class="app-span-2" name="dateAdded" type="date" label="Date added" value="${values.dateAdded}" ${errors.dateAdded ? html`with-hint` : ""}>${fieldError(errors, "dateAdded")}</wa-input>
          <wa-input class="app-span-2" name="dateEstimated" type="date" label="Deadline" value="${values.dateEstimated ?? ""}" with-clear hint="Leave empty for no deadline." ${errors.dateEstimated ? html`with-hint` : ""}>${fieldError(errors, "dateEstimated")}</wa-input>
          <wa-input class="app-span-2" name="days" type="number" min="0" step="1" label="Estimated work days" value="${values.days || ""}" ${errors.days ? html`with-hint` : ""}>${fieldError(errors, "days")}</wa-input>
          <wa-input class="app-span-2" name="priceEstimated" type="number" min="0" step="1" label="Estimated price" value="${values.priceEstimated || ""}" ${errors.priceEstimated ? html`with-hint` : ""}>
            <span slot="end" class="wa-caption-s">${currency}</span>${fieldError(errors, "priceEstimated")}
          </wa-input>
          <wa-input class="app-span-2" name="priceFinal" type="number" min="0" step="1" label="Final price" value="${values.priceFinal || ""}" hint="Used in reports instead of the estimate, when set." ${errors.priceFinal ? html`with-hint` : ""}>
            <span slot="end" class="wa-caption-s">${currency}</span>${fieldError(errors, "priceFinal")}
          </wa-input>
          <wa-textarea class="app-span-6" name="description" label="Description" value="${values.description}" rows="4" resize="auto"></wa-textarea>
        </div>
        <div class="wa-cluster wa-gap-xs">
          <wa-button type="submit" variant="brand">${isNew ? "Create project" : "Save changes"}</wa-button>
          <wa-button appearance="plain" href="${isNew ? "/projects" : `/projects/${values.id}`}">Cancel</wa-button>
        </div>
      </form>
    </wa-card>
  `;
}

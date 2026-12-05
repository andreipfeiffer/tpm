import { html } from "hono/html";
import type { ClientRow } from "../data/clients.ts";
import type { ProjectListRow } from "../data/projects.ts";
import type { Page } from "../lib/pagination.ts";
import { confirmDelete, emptyState, pageHeader, pager, urlWith, type Html } from "./components.ts";
import { deleteDialog, projectRows, projectTable, type Clock } from "./projects.ts";

export function clientsListPage(opts: {
  query: string;
  rows: ClientRow[];
  page: Page;
  unassigned: number;
}): Html {
  const { query, rows, page, unassigned } = opts;
  return html`
    ${pageHeader("Clients", html`<wa-button variant="brand" data-dialog="open new-client"><wa-icon slot="start" name="plus"></wa-icon>New client</wa-button>`)}
    <form method="get" action="/clients" class="app-search" role="search">
      <wa-input name="q" value="${query}" placeholder="Search clients" with-clear aria-label="Search clients" data-clear-submits>
        <wa-icon slot="start" name="magnifying-glass"></wa-icon>
      </wa-input>
    </form>
    ${rows.length || (!query && unassigned)
      ? html`<div class="app-table-wrap">
          <table class="app-table">
            <thead><tr><th>Client</th><th class="app-cell-num app-col-count">Projects</th><th>Notes</th></tr></thead>
            <tbody>
              ${!query && page.page === 1 && unassigned
                ? html`<tr class="app-row">
                    <td><a href="/clients/none" class="app-title-link">No client</a></td>
                    <td class="app-cell-num">${unassigned}</td>
                    <td class="wa-caption-m">Projects not assigned to a client</td>
                  </tr>`
                : ""}
              ${rows.map(
                (cl) => html`<tr class="app-row">
                  <td><a href="/clients/${cl.id}" class="app-title-link">${cl.name}</a></td>
                  <td class="app-cell-num">${cl.projectCount}</td>
                  <td class="wa-caption-m">${cl.description}</td>
                </tr>`,
              )}
            </tbody>
          </table>
        </div>
        ${pager(page, (p) => urlWith("/clients", { q: query, page: p }), "Clients pages", "clients")}`
      : emptyState(query ? `No clients match "${query}".` : "No clients yet.")}
    <wa-dialog id="new-client" label="New client">
      <form method="post" action="/clients" class="wa-stack wa-gap-l">
        <wa-input name="name" label="Name" required minlength="2" maxlength="255" autofocus></wa-input>
        <wa-textarea name="description" label="Notes" rows="3"></wa-textarea>
        <div class="wa-cluster wa-gap-xs app-dialog-actions">
          <wa-button appearance="plain" data-dialog="close">Cancel</wa-button>
          <wa-button variant="brand" type="submit">Add client</wa-button>
        </div>
      </form>
    </wa-dialog>
  `;
}

export function clientDetailPage(opts: {
  client: ClientRow | null; // null = projects without a client
  rows: ProjectListRow[];
  page: Page;
  clock: Clock;
  currency: string;
  back: string;
}): Html {
  const { client, rows, page, clock, currency, back } = opts;
  const base = client ? `/clients/${client.id}` : "/clients/none";
  const actions = client
    ? html`<wa-button href="${urlWith("/projects/new", { client: client.name })}" variant="brand"><wa-icon slot="start" name="plus"></wa-icon>New project</wa-button>
        <wa-button data-dialog="open edit-client"><wa-icon slot="start" name="pen"></wa-icon>Edit</wa-button>
        <wa-button class="app-btn-danger" appearance="plain" data-dialog="open delete-client"><wa-icon name="trash-can" label="Delete client"></wa-icon></wa-button>`
    : "";
  return html`
    ${pageHeader(client ? client.name : "No client", actions, client ? client.description : "Projects not assigned to a client", [
      { label: "Clients", href: "/clients" },
      { label: client ? client.name : "No client" },
    ])}
    ${rows.length
      ? html`${projectTable(projectRows(rows, clock, currency, back, { showClient: false }), "client")}
        ${pager(page, (p) => urlWith(base, { page: p }), "Client projects pages", "projects")}`
      : emptyState("No projects here yet.")}
    ${deleteDialog()}
    ${client
      ? html`<wa-dialog id="edit-client" label="Edit client">
          <form method="post" action="/clients/${client.id}" class="wa-stack wa-gap-l">
            <wa-input name="name" label="Name" value="${client.name}" required minlength="2" maxlength="255"></wa-input>
            <wa-textarea name="description" label="Notes" value="${client.description}" rows="3"></wa-textarea>
            <div class="wa-cluster wa-gap-xs app-dialog-actions">
              <wa-button appearance="plain" data-dialog="close">Cancel</wa-button>
              <wa-button variant="brand" type="submit">Save</wa-button>
            </div>
          </form>
        </wa-dialog>
        ${confirmDelete("delete-client", `/clients/${client.id}/delete`, client.name, "/clients", client.projectCount ? html`Its ${client.projectCount} project(s) are kept, without a client.` : "")}`
      : ""}
  `;
}

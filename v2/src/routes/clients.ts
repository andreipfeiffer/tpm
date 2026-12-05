import { Hono, type Context } from "hono";
import type { AppEnv } from "../auth/sessions.ts";
import { config } from "../config.ts";
import {
  countClients,
  countUnassignedProjects,
  createClient,
  deleteClient,
  getClient,
  listClients,
  searchClientNames,
  updateClient,
} from "../data/clients.ts";
import { countClientProjects, listClientProjects } from "../data/projects.ts";
import { setFlash, takeFlash } from "../lib/flash.ts";
import { parseId, text } from "../lib/forms.ts";
import { paginate } from "../lib/pagination.ts";
import { clientDetailPage, clientsListPage } from "../views/clients.ts";
import { layout } from "../views/layout.ts";

const PAGE_SIZE = 25;
const PROJECTS_PAGE_SIZE = 20;

export const clientRoutes = new Hono<AppEnv>();

clientRoutes.get("/", async (c) => {
  const user = c.get("user");
  const query = (c.req.query("q") ?? "").trim().slice(0, 100);
  const page = paginate(c.req.query("page"), await countClients(user.id, query), PAGE_SIZE);
  const [rows, unassigned] = await Promise.all([
    listClients(user.id, query, page.pageSize, page.offset),
    query ? 0 : countUnassignedProjects(user.id),
  ]);
  return c.html(
    layout({ title: "Clients", user, nav: "clients", flash: takeFlash(c), body: clientsListPage({ query, rows, page, unassigned }) }),
  );
});

/** JSON for the client field of the project form. */
clientRoutes.get("/search", async (c) => {
  const user = c.get("user");
  const results = await searchClientNames(user.id, (c.req.query("q") ?? "").slice(0, 100));
  return c.json(results);
});

clientRoutes.post("/", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  const name = text(body, "name").slice(0, 255);
  if (name.length < 2) {
    setFlash(c, "A client name needs at least 2 characters.", "danger");
    return c.redirect("/clients");
  }
  const id = await createClient(user.id, name, text(body, "description"));
  setFlash(c, `Client "${name}" was added.`);
  return c.redirect(`/clients/${id}`);
});

async function showClient(c: Context<AppEnv>, clientId: number | null) {
  const user = c.get("user");
  const client = clientId === null ? null : await getClient(user.id, clientId);
  if (clientId !== null && !client) return c.notFound();
  const page = paginate(c.req.query("page"), await countClientProjects(user.id, clientId), PROJECTS_PAGE_SIZE);
  const rows = await listClientProjects(user.id, clientId, page.pageSize, page.offset);
  const url = new URL(c.req.url);
  return c.html(
    layout({
      title: client?.name ?? "No client",
      user,
      nav: "clients",
      flash: takeFlash(c),
      body: clientDetailPage({
        client,
        rows,
        page,
        clock: { now: new Date(), timeZone: config.timeZone },
        currency: user.currency,
        back: url.pathname + url.search,
      }),
    }),
  );
}

clientRoutes.get("/none", (c) => showClient(c, null));

clientRoutes.get("/:id", (c) => {
  const id = parseId(c.req.param("id"));
  return id ? showClient(c, id) : c.notFound();
});

clientRoutes.post("/:id", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  if (!id || !(await getClient(user.id, id))) return c.notFound();
  const body = await c.req.parseBody();
  const name = text(body, "name").slice(0, 255);
  if (name.length < 2) {
    setFlash(c, "A client name needs at least 2 characters.", "danger");
  } else {
    await updateClient(user.id, id, name, text(body, "description"));
    setFlash(c, "Client saved.");
  }
  return c.redirect(`/clients/${id}`);
});

clientRoutes.post("/:id/delete", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  const client = id ? await getClient(user.id, id) : null;
  if (!client) return c.notFound();
  await deleteClient(user.id, client.id);
  setFlash(c, `Client "${client.name}" was deleted.`);
  return c.redirect("/clients");
});

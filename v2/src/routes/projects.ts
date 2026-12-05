import { Hono } from "hono";
import type { AppEnv } from "../auth/sessions.ts";
import { config } from "../config.ts";
import {
  countByStatus,
  deleteProject,
  getProject,
  listProjects,
  listStatusHistory,
  saveProject,
  setProjectStatus,
  type ProjectFilter,
} from "../data/projects.ts";
import { listSeparators } from "../data/separators.ts";
import { toYmd } from "../lib/dates.ts";
import { safeRedirectPath, setFlash, takeFlash } from "../lib/flash.ts";
import { parseId, parseProjectForm, text } from "../lib/forms.ts";
import { paginate } from "../lib/pagination.ts";
import { isActiveStatus, isStatus } from "../lib/statuses.ts";
import { layout } from "../views/layout.ts";
import { projectDetailPage, projectFormPage, projectsListPage } from "../views/projects.ts";

const PAGE_SIZE = 20;

export const projectRoutes = new Hono<AppEnv>();

const clock = () => ({ now: new Date(), timeZone: config.timeZone });
const fullPath = (url: string) => {
  const u = new URL(url);
  return u.pathname + u.search;
};

projectRoutes.get("/", async (c) => {
  const user = c.get("user");
  const rawStatus = c.req.query("status");
  const filter: ProjectFilter = isStatus(rawStatus) ? rawStatus : "active";
  const counts = await countByStatus(user.id);
  const page = paginate(c.req.query("page"), counts[filter], PAGE_SIZE);
  // past page 1, also fetch the row before the page: its deadline decides whether the page opens with a separator
  const before = page.offset > 0 ? 1 : 0;
  const fetched = await listProjects(user.id, filter, page.pageSize + before, page.offset - before);
  const rows = fetched.slice(before);
  const prevDeadline = before ? (fetched[0]?.dateEstimated ?? null) : null;
  const separators = filter === "active" || isActiveStatus(filter) ? await listSeparators(user.id) : [];
  return c.html(
    layout({
      title: "Projects",
      user,
      nav: "projects",
      flash: takeFlash(c),
      body: projectsListPage({ filter, counts, rows, page, clock: clock(), currency: user.currency, back: fullPath(c.req.url), separators, prevDeadline }),
    }),
  );
});

projectRoutes.get("/new", (c) => {
  const user = c.get("user");
  const today = toYmd(new Date(), config.timeZone);
  return c.html(
    layout({
      title: "New project",
      user,
      nav: "projects",
      body: projectFormPage(
        {
          id: null,
          name: "",
          clientName: c.req.query("client") ?? "",
          status: "on hold",
          days: 0,
          priceEstimated: 0,
          priceFinal: 0,
          dateAdded: today,
          dateEstimated: null,
          description: "",
        },
        {},
        user.currency,
      ),
    }),
  );
});

projectRoutes.post("/", async (c) => {
  const user = c.get("user");
  const { input, errors } = parseProjectForm(await c.req.parseBody(), toYmd(new Date(), config.timeZone));
  if (Object.keys(errors).length) {
    return c.html(
      layout({ title: "New project", user, nav: "projects", body: projectFormPage({ ...input, id: null }, errors, user.currency) }),
      422,
    );
  }
  const id = await saveProject(user.id, null, input);
  setFlash(c, `Project "${input.name}" was created.`);
  return c.redirect(`/projects/${id}`);
});

projectRoutes.get("/:id", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  const project = id ? await getProject(user.id, id) : null;
  if (!project) return c.notFound();
  const history = await listStatusHistory(project.id);
  return c.html(
    layout({
      title: project.name,
      user,
      nav: "projects",
      flash: takeFlash(c),
      body: projectDetailPage({ project, history, clock: clock(), currency: user.currency }),
    }),
  );
});

projectRoutes.get("/:id/edit", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  const p = id ? await getProject(user.id, id) : null;
  if (!p) return c.notFound();
  return c.html(
    layout({
      title: `Edit ${p.name}`,
      user,
      nav: "projects",
      body: projectFormPage(
        {
          id: p.id,
          name: p.name,
          clientName: p.clientName ?? "",
          status: p.status,
          days: p.days,
          priceEstimated: p.priceEstimated,
          priceFinal: p.priceFinal,
          dateAdded: p.dateAdded,
          dateEstimated: p.dateEstimated,
          description: p.description,
        },
        {},
        user.currency,
      ),
    }),
  );
});

projectRoutes.post("/:id", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  if (!id) return c.notFound();
  const { input, errors } = parseProjectForm(await c.req.parseBody(), toYmd(new Date(), config.timeZone));
  if (Object.keys(errors).length) {
    return c.html(
      layout({ title: `Edit ${input.name || "project"}`, user, nav: "projects", body: projectFormPage({ ...input, id }, errors, user.currency) }),
      422,
    );
  }
  const saved = await saveProject(user.id, id, input);
  if (!saved) return c.notFound();
  setFlash(c, "Project saved.");
  return c.redirect(`/projects/${id}`);
});

/** Status change from a list or the detail page (the select submits its own small form). */
projectRoutes.post("/:id/status", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  const body = await c.req.parseBody();
  const status = text(body, "status");
  if (!id || !isStatus(status) || !(await setProjectStatus(user.id, id, status))) return c.notFound();
  setFlash(c, `Status changed to "${status}".`);
  return c.redirect(safeRedirectPath(body.back, "/projects"));
});

projectRoutes.post("/:id/delete", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  const body = await c.req.parseBody();
  if (!id || !(await deleteProject(user.id, id))) return c.notFound();
  setFlash(c, "Project deleted.");
  const back = safeRedirectPath(body.back, "/projects");
  // never send the user back to the page of the project that no longer exists
  return c.redirect(back.startsWith(`/projects/${id}`) ? "/projects" : back);
});

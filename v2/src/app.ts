import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { csrf } from "hono/csrf";
import { html } from "hono/html";
import { secureHeaders } from "hono/secure-headers";
import { serveStatic } from "@hono/node-server/serve-static";
import { requireUser, type AppEnv } from "./auth/sessions.ts";
import { authRoutes } from "./routes/auth.ts";
import { clientRoutes } from "./routes/clients.ts";
import { projectRoutes } from "./routes/projects.ts";
import { reportRoutes } from "./routes/reports.ts";
import { settingsRoutes } from "./routes/settings.ts";
import { layout } from "./views/layout.ts";

const root = new URL("..", import.meta.url).pathname;

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use(secureHeaders({ crossOriginEmbedderPolicy: false }));
  // Form posts must come from this site (checks the Origin header).
  app.use(csrf());

  // Static files: our own, plus the browser builds of Web Awesome and Chart.js straight from node_modules.
  const cache = (seconds: number) => ({ "Cache-Control": `public, max-age=${seconds}` });
  app.use(
    "/static/*",
    serveStatic({ root, rewriteRequestPath: (p) => p.replace(/^\/static/, "/public"), onFound: (_p, c) => c.header("Cache-Control", cache(300)["Cache-Control"]) }),
  );
  app.use(
    "/vendor/webawesome/*",
    serveStatic({
      root,
      rewriteRequestPath: (p) => p.replace(/^\/vendor\/webawesome/, "/node_modules/@awesome.me/webawesome/dist-cdn"),
      onFound: (_p, c) => c.header("Cache-Control", cache(86_400)["Cache-Control"]),
    }),
  );
  app.use(
    "/vendor/chart.js",
    serveStatic({ path: `${root}node_modules/chart.js/dist/chart.umd.min.js` }),
  );

  app.get("/health", (c) => c.text("ok"));
  app.route("/", authRoutes);

  app.use("*", requireUser);
  app.get("/", (c) => c.redirect("/projects"));
  app.route("/projects", projectRoutes);
  app.route("/clients", clientRoutes);
  app.route("/reports", reportRoutes);
  app.route("/settings", settingsRoutes);

  app.notFound((c) =>
    c.html(
      layout({
        title: "Not found",
        user: c.get("user"),
        body: html`<div class="app-empty wa-stack wa-align-items-center wa-gap-m">
          <h1 class="wa-heading-xl">Page not found</h1>
          <wa-button href="/projects" variant="brand">Back to projects</wa-button>
        </div>`,
      }),
      404,
    ),
  );
  app.onError((error, c) => {
    // e.g. the CSRF check's 403: keep its status instead of turning it into a 500
    if (error instanceof HTTPException) return error.getResponse();
    console.error(`${c.req.method} ${c.req.path}`, error);
    return c.html(
      layout({
        title: "Error",
        user: c.get("user"),
        body: html`<wa-callout variant="danger"><wa-icon slot="icon" name="triangle-exclamation"></wa-icon>Something went wrong. Please try again.</wa-callout>`,
      }),
      500,
    );
  });

  return app;
}

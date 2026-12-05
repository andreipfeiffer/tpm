import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { compress } from "hono/compress";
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
import { SCRIPT, STYLES } from "./views/bundles.ts";
import { icon, ICON_SPRITE, ICON_SPRITE_URL } from "./views/icons.ts";
import { layout } from "./views/layout.ts";

const root = new URL("..", import.meta.url).pathname;

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use(secureHeaders({ crossOriginEmbedderPolicy: false }));
  // Form posts must come from this site (checks the Origin header).
  app.use(csrf());
  // gzip pages, styles and scripts (the browser says which encodings it accepts)
  app.use(compress());

  // Static files: our own, plus the browser builds of Web Awesome and Chart.js straight from node_modules.
  const cache = (seconds: number) => ({ "Cache-Control": `public, max-age=${seconds}` });
  // the icon sprite (see views/icons.ts): its URL carries a hash of its content, so it can be cached for a year
  const forever = "public, max-age=31536000, immutable";
  app.get(ICON_SPRITE_URL.split("?")[0]!, (c) => c.body(ICON_SPRITE, 200, { "Content-Type": "image/svg+xml", "Cache-Control": forever }));
  // the page stylesheet and script, bundled at startup (see views/bundles.ts), are cached the same way
  for (const b of [STYLES, SCRIPT]) {
    app.get(b.path, (c) => c.body(b.body, 200, { "Content-Type": b.type, "Cache-Control": forever }));
  }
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
        body: html`<wa-callout variant="danger">${icon("triangle-exclamation", { slot: "icon" })}Something went wrong. Please try again.</wa-callout>`,
      }),
      500,
    );
  });

  return app;
}

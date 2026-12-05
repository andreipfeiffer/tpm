import { html } from "hono/html";
import type { Flash } from "../lib/flash.ts";
import type { SessionUser } from "../auth/sessions.ts";
import type { Html } from "./components.ts";
import { icon } from "./icons.ts";

export const WA = "/vendor/webawesome";

type NavKey = "projects" | "clients" | "reports" | "settings" | null;

export type LayoutProps = {
  title: string;
  user?: SessionUser | null;
  nav?: NavKey;
  flash?: Flash | null;
  scripts?: string[];
  body: Html;
};

function navLink(href: string, label: string, active: boolean): Html {
  return html`<a class="app-nav__link${active ? " is-active" : ""}" href="${href}" ${active ? html`aria-current="page"` : ""}>${label}</a>`;
}

export function layout({ title, user, nav = null, flash, scripts = [], body }: LayoutProps): Html {
  return html`<!doctype html>
<html lang="en" class="wa-theme-default wa-palette-default wa-light wa-cloak">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} · tPM</title>
    <link rel="icon" href="/static/favicon.ico">
    <script>
      // follow the OS light/dark preference before first paint
      if (matchMedia("(prefers-color-scheme: dark)").matches) {
        document.documentElement.classList.replace("wa-light", "wa-dark");
      }
    </script>
    <link rel="stylesheet" href="${WA}/styles/webawesome.css">
    <link rel="stylesheet" href="/static/css/app.css">
    <!-- components are defined before the first paint (see public/js/components.js) -->
    <script type="module" blocking="render" src="/static/js/components.js"></script>
    <!-- sets Web Awesome's base path and catches any component missing from components.js -->
    <script type="module" src="${WA}/webawesome.loader.js"></script>
    <script type="module" src="/static/js/app.js"></script>
    ${scripts.map((src) => html`<script type="module" src="${src}"></script>`)}
  </head>
  <body>
    ${user
      ? html`<header class="app-header">
          <div class="app-container wa-split">
            <div class="wa-cluster wa-gap-xl">
              <a class="app-logo" href="/projects" aria-label="tPM home"><img src="/static/tpm-logo.svg" alt="tPM" height="24"></a>
              <nav class="wa-cluster wa-gap-xs app-nav" aria-label="Main">
                ${navLink("/projects", "Projects", nav === "projects")}
                ${navLink("/clients", "Clients", nav === "clients")}
                ${navLink("/reports", "Reports", nav === "reports")}
              </nav>
            </div>
            <wa-button class="app-account${nav === "settings" ? " is-active" : ""}" href="/settings" appearance="plain" size="small" title="Settings">
              ${icon("circle-user", { label: "Settings", slot: "start" })}<span class="app-desktop-only">${user.email}</span>
            </wa-button>
          </div>
        </header>`
      : ""}
    ${flash
      ? html`<div class="app-toast" role="${flash.kind === "success" ? "status" : "alert"}">
          <wa-callout class="app-flash" variant="${flash.kind}" data-autohide>
            ${icon(flash.kind === "success" ? "circle-check" : "triangle-exclamation", { slot: "icon" })}
            <div class="wa-split wa-gap-s app-flash__body">
              <span>${flash.message}</span>
              <wa-button appearance="plain" size="small" data-flash-close>${icon("xmark", { label: "Close" })}</wa-button>
            </div>
          </wa-callout>
        </div>`
      : ""}
    <main class="app-container app-main">
      ${body}
    </main>
    <footer class="app-container app-footer wa-caption-s">
      tPM v2 · tiny Project Manager
    </footer>
  </body>
</html>`;
}

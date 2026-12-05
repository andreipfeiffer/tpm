// ICONS: use icon() for every icon in the app, never <wa-icon name="…">.
//
// <wa-icon> fetches each SVG with JavaScript after the page has painted (from Font Awesome's
// CDN by default), so icons blink in on every page load. Instead, the icons below are packed
// into one SVG sprite, served at ICON_SPRITE_URL and cached for a year (the URL changes when the
// sprite does), and each icon is drawn as <svg><use href="sprite#name"></svg>, which the
// browser paints with the page and colours with the text colour (currentColor).
//
// To add an icon: find its name at https://fontawesome.com/search?ic=free (solid style),
// add it to ICON_NAMES, and call icon("its-name"). The SVGs come from @fortawesome/fontawesome-free.
// (Web Awesome's own components keep their built-in icons, such as the select caret.)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { html } from "hono/html";
import type { Html } from "./components.ts";

const ICON_NAMES = [
  "chevron-left",
  "chevron-right",
  "circle-check",
  "circle-info",
  "circle-user",
  "folder-open",
  "hourglass-half",
  "magnifying-glass",
  "pen",
  "plus",
  "right-from-bracket",
  "trash-can",
  "triangle-exclamation",
  "xmark",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

const SOURCE = new URL("../../node_modules/@fortawesome/fontawesome-free/svgs/solid/", import.meta.url);

const icons = new Map<IconName, { viewBox: string; body: string }>();
for (const name of ICON_NAMES) {
  const svg = readFileSync(new URL(`${name}.svg`, SOURCE), "utf8");
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1];
  const body = svg
    .replace(/^[\s\S]*?<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  if (!viewBox || !body) throw new Error(`Can't read the ${name} icon`);
  icons.set(name, { viewBox, body });
}

/** The sprite: one <symbol> per icon. */
export const ICON_SPRITE =
  `<svg xmlns="http://www.w3.org/2000/svg">` +
  `<!-- Font Awesome Free 7 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free (Icons: CC BY 4.0) -->` +
  [...icons].map(([name, i]) => `<symbol id="${name}" viewBox="${i.viewBox}">${i.body}</symbol>`).join("") +
  `</svg>`;

export const ICON_SPRITE_URL = `/static/icons.svg?v=${createHash("sha256").update(ICON_SPRITE).digest("hex").slice(0, 10)}`;

/**
 * An icon from the sprite, 1em tall and in the text colour.
 * Give a label when the icon is the only content of a button or link (it becomes its name);
 * leave it out for icons next to text, which are hidden from screen readers.
 */
export function icon(name: IconName, opts: { label?: string; slot?: string; class?: string } = {}): Html {
  const { viewBox } = icons.get(name)!;
  return html`<svg class="app-icon${opts.class ? ` ${opts.class}` : ""}" viewBox="${viewBox}"${opts.slot ? html` slot="${opts.slot}"` : ""}${opts.label ? html` role="img" aria-label="${opts.label}"` : html` aria-hidden="true"`} focusable="false"><use href="${ICON_SPRITE_URL}#${name}"></use></svg>`;
}

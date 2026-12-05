// BUNDLES: the stylesheet and script every page loads, built by esbuild when the server starts.
//
// Served file by file, Web Awesome is ~30 stylesheets (nested @imports) and ~100 script chunks, all
// needed before the first paint: on a slow phone connection that is seconds of round trips. Instead,
// public/css/app.css (with Web Awesome's styles) and public/js/main.js (components + app behaviours)
// are each bundled and minified into one file, served at a URL that carries a hash of its content and
// cached for a year, like the icon sprite. Edit the source files as usual: the server rebuilds them
// on restart (`npm run dev` restarts when anything in public/ changes).
//
// Page-specific scripts (such as the reports charts) are still served from /static on their own.
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";

const root = fileURLToPath(new URL("../../", import.meta.url));
const webAwesome = `${root}node_modules/@awesome.me/webawesome/dist-cdn`;

// the sources import Web Awesome by the URL it is served at (/vendor/webawesome/...): point that at node_modules
const vendorPaths: Plugin = {
  name: "vendor-paths",
  setup(b) {
    b.onResolve({ filter: /^\/vendor\/webawesome\// }, (args) => ({
      path: webAwesome + args.path.slice("/vendor/webawesome".length),
    }));
  },
};

async function bundle(entry: string, type: string) {
  const result = await build({
    entryPoints: [`${root}public/${entry}`],
    bundle: true,
    minify: true,
    write: false,
    format: "esm",
    target: "es2022",
    legalComments: "none",
    logLevel: "silent",
    plugins: [vendorPaths],
  });
  const body = result.outputFiles[0]!.text;
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 10);
  const name = entry.split("/").pop()!;
  return { url: `/static/bundle/${name}?v=${hash}`, path: `/static/bundle/${name}`, body, type };
}

export const STYLES = await bundle("css/app.css", "text/css; charset=utf-8");
export const SCRIPT = await bundle("js/main.js", "text/javascript; charset=utf-8");

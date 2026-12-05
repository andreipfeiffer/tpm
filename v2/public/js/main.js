// @ts-check
// The script every page loads, bundled with what it imports into one file (see src/views/bundles.ts).
import "./components.js";
import "./app.js";

// A safety net for a Web Awesome component missing from components.js: load it on its own after the
// first paint and say so, so it gets added there. (Web Awesome's own loader would add ~100 KB.)
for (const tag of new Set([...document.querySelectorAll(":not(:defined)")].map((el) => el.localName))) {
  if (!tag.startsWith("wa-")) continue;
  const name = tag.slice(3);
  console.warn(`<${tag}> is not in public/js/components.js: loading it separately`);
  import(`/vendor/webawesome/components/${name}/${name}.js`);
}

// @ts-check
// Small behaviours on top of the server-rendered pages. Plain JS, bundled into main.js at server start.

/** @typedef {HTMLElement & { value: string, open?: boolean }} WaControl */

// ---- status select in lists: submit its form as soon as the value changes ----
document.addEventListener("change", (event) => {
  const target = /** @type {HTMLElement} */ (event.target);
  const form = target.closest("form[data-status-form]");
  if (form instanceof HTMLFormElement && target.localName === "wa-select") {
    form.requestSubmit();
  }
});

// ---- one shared delete dialog, filled from the clicked button ----
document.addEventListener("click", (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest("[data-delete-action]");
  if (!(button instanceof HTMLElement)) return;
  const dialog = /** @type {WaControl | null} */ (document.getElementById("delete-dialog"));
  const form = dialog?.querySelector("form[data-delete-form]");
  if (!dialog || !(form instanceof HTMLFormElement)) return;
  form.action = button.dataset.deleteAction ?? "";
  const back = form.querySelector('input[name="back"]');
  if (back instanceof HTMLInputElement) back.value = button.dataset.deleteBack ?? "/projects";
  const label = form.querySelector("[data-delete-label]");
  if (label) label.textContent = button.dataset.deleteName ?? "this project";
  dialog.open = true;
});

// ---- clearing the search box shows all results again ----
document.addEventListener("wa-clear", (event) => {
  const target = /** @type {HTMLElement} */ (event.target);
  if (target.hasAttribute("data-clear-submits")) {
    const form = target.closest("form");
    if (form) setTimeout(() => form.requestSubmit());
  }
});

// ---- toasts: success fades out after a few seconds, errors stay until closed ----
/** @param {Element} callout */
function hideToast(callout) {
  callout.classList.add("is-hiding");
  setTimeout(() => (callout.closest(".app-toast") ?? callout).remove(), 600);
}
for (const callout of document.querySelectorAll('[data-autohide][variant="success"]')) {
  setTimeout(() => hideToast(callout), 4000);
}
document.addEventListener("click", (event) => {
  const button = event.target instanceof Element ? event.target.closest("[data-flash-close]") : null;
  const callout = button?.closest(".app-flash");
  if (callout) hideToast(callout);
});

// ---- client field of the project form: suggest existing clients ----
for (const field of document.querySelectorAll("[data-client-search]")) {
  const input = /** @type {WaControl | null} */ (field.querySelector('wa-input[name="clientName"]'));
  const list = /** @type {HTMLElement | null} */ (field.querySelector("[data-suggestions]"));
  if (input && list) setupClientSearch(input, list);
}

/**
 * @param {WaControl} input
 * @param {HTMLElement} list
 */
function setupClientSearch(input, list) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  /** @type {AbortController | undefined} */
  let pending;
  let active = -1;

  const options = () => /** @type {HTMLButtonElement[]} */ ([...list.querySelectorAll("button")]);
  const close = () => {
    list.hidden = true;
    active = -1;
  };
  const highlight = (/** @type {number} */ index) => {
    const all = options();
    active = (index + all.length) % all.length;
    all.forEach((o, i) => o.setAttribute("aria-selected", String(i === active)));
  };
  const choose = (/** @type {string} */ name) => {
    input.value = name;
    close();
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const query = input.value.trim();
    if (query.length < 1) return close();
    timer = setTimeout(async () => {
      pending?.abort();
      pending = new AbortController();
      try {
        const res = await fetch(`/clients/search?q=${encodeURIComponent(query)}`, {
          headers: { Accept: "application/json" },
          signal: pending.signal,
        });
        /** @type {{ id: number, name: string }[]} */
        const clients = res.ok ? await res.json() : [];
        const exact = clients.some((c) => c.name.toLowerCase() === query.toLowerCase());
        list.replaceChildren(
          ...clients.map((c) => {
            const option = document.createElement("button");
            option.type = "button";
            option.setAttribute("role", "option");
            option.textContent = c.name;
            option.addEventListener("mousedown", (e) => {
              e.preventDefault(); // keep focus in the input
              choose(c.name);
            });
            return option;
          }),
        );
        if (!exact && query) {
          const hint = document.createElement("small");
          hint.className = "wa-caption-s";
          hint.textContent = `"${query}" will be added as a new client`;
          list.append(hint);
        }
        list.hidden = list.childElementCount === 0;
        active = -1;
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) close();
      }
    }, 150);
  });

  input.addEventListener("keydown", (event) => {
    if (list.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      highlight(active + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      choose(options()[active]?.textContent ?? "");
    } else if (event.key === "Escape") {
      close();
    }
  });
  input.addEventListener("blur", () => setTimeout(close, 100));
}

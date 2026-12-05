import { Hono } from "hono";
import { html } from "hono/html";
import type { AppEnv } from "../auth/sessions.ts";
import { addSeparator, deleteSeparator, listSeparators } from "../data/separators.ts";
import { describeSeparator, parseSeparatorForm } from "../lib/separators.ts";
import { checkPassword, findUserById, setPassword } from "../data/users.ts";
import { setFlash, takeFlash } from "../lib/flash.ts";
import { parseId } from "../lib/forms.ts";
import { pageHeader } from "../views/components.ts";
import { layout } from "../views/layout.ts";
import { icon } from "../views/icons.ts";

export const settingsRoutes = new Hono<AppEnv>();

const MIN_PASSWORD = 8;

settingsRoutes.get("/", async (c) => {
  const user = c.get("user");
  const separators = await listSeparators(user.id);
  return c.html(
    layout({
      title: "Settings",
      user,
      nav: "settings",
      flash: takeFlash(c),
      body: html`
        ${pageHeader(
          "Settings",
          html`<form method="post" action="/logout"><wa-button type="submit">${icon("right-from-bracket", { slot: "start" })}Log out</wa-button></form>`,
          user.email,
        )}
        <div class="wa-grid wa-gap-xl app-settings">
          <wa-card>
            <h2 slot="header" class="wa-heading-m">Date separators</h2>
            <div class="wa-stack wa-gap-l">
              ${separators.length
                ? html`<ul class="app-separator-list" aria-label="Date separators">
                    ${separators.map((sep) => {
                      const d = describeSeparator(sep);
                      return html`<li class="wa-split">
                        <span>${d.date} <wa-tag size="small" appearance="filled" variant="${sep.year === null ? "brand" : "neutral"}">${d.repeat}</wa-tag></span>
                        <form method="post" action="/settings/separators/${sep.id}/delete">
                          <wa-button class="app-btn-danger" type="submit" appearance="plain" size="small">${icon("trash-can", { label: `Remove ${d.date}` })}</wa-button>
                        </form>
                      </li>`;
                    })}
                  </ul>`
                : html`<p class="app-flush">No separators: the list has no dividers.</p>`}
              <form method="post" action="/settings/separators" class="wa-stack wa-gap-m">
                <wa-input name="date" type="date" label="Date" required></wa-input>
                <wa-radio-group name="repeat" label="Repeat" value="yearly" orientation="horizontal">
                  <wa-radio value="yearly" appearance="button">Every year</wa-radio>
                  <wa-radio value="once" appearance="button">Only once</wa-radio>
                </wa-radio-group>
                <div><wa-button type="submit" variant="brand">Add separator</wa-button></div>
              </form>
            </div>
          </wa-card>
          <wa-card>
            <h2 slot="header" class="wa-heading-m">Password</h2>
            <form method="post" action="/settings/password" class="wa-stack wa-gap-l">
              <input type="text" name="username" value="${user.email}" autocomplete="username" hidden>
              <wa-input name="current" type="password" label="Current password" autocomplete="current-password" password-toggle required></wa-input>
              <wa-input name="password" type="password" label="New password" autocomplete="new-password" password-toggle required minlength="${MIN_PASSWORD}" hint="At least ${MIN_PASSWORD} characters."></wa-input>
              <wa-input name="confirm" type="password" label="Repeat new password" autocomplete="new-password" password-toggle required></wa-input>
              <div><wa-button type="submit" variant="brand">Change password</wa-button></div>
            </form>
          </wa-card>
        </div>`,
    }),
  );
});

settingsRoutes.post("/password", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  const current = typeof body.current === "string" ? body.current : "";
  const password = typeof body.password === "string" ? body.password : "";
  const confirm = typeof body.confirm === "string" ? body.confirm : "";
  const record = await findUserById(user.id);

  if (!record || !(await checkPassword(record, current))) {
    setFlash(c, "The current password is wrong.", "danger");
  } else if (password.length < MIN_PASSWORD) {
    setFlash(c, `The new password needs at least ${MIN_PASSWORD} characters.`, "danger");
  } else if (password !== confirm) {
    setFlash(c, "The two new passwords don't match.", "danger");
  } else {
    await setPassword(user.id, password);
    setFlash(c, "Password changed.");
  }
  return c.redirect("/settings");
});

settingsRoutes.post("/separators", async (c) => {
  const user = c.get("user");
  const { separator, error } = parseSeparatorForm(await c.req.parseBody());
  if (!separator) {
    setFlash(c, error ?? "Invalid separator.", "danger");
  } else {
    const d = describeSeparator(separator);
    const added = await addSeparator(user.id, separator);
    setFlash(c, added ? `Added a separator on ${d.date}, ${d.repeat}.` : `There is already a separator on ${d.date}, ${d.repeat}.`, added ? "success" : "danger");
  }
  return c.redirect("/settings");
});

settingsRoutes.post("/separators/:id/delete", async (c) => {
  const user = c.get("user");
  const id = parseId(c.req.param("id"));
  if (!id || !(await deleteSeparator(user.id, id))) return c.notFound();
  setFlash(c, "Separator removed.");
  return c.redirect("/settings");
});

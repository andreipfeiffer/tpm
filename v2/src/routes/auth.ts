import { Hono } from "hono";
import { html } from "hono/html";
import { currentUser, endSession, startSession } from "../auth/sessions.ts";
import { dummyVerify } from "../auth/passwords.ts";
import { checkPassword, findUserByEmail } from "../data/users.ts";
import { safeRedirectPath } from "../lib/flash.ts";
import { layout } from "../views/layout.ts";
import { icon } from "../views/icons.ts";

function loginPage(next: string, error = "", email = "") {
  return layout({
    title: "Log in",
    body: html`<section class="app-login wa-stack wa-gap-xl">
      <div class="wa-stack wa-align-items-center wa-gap-s">
        <img src="/static/tpm-logo.svg" alt="tPM" height="40">
        <p class="wa-caption-m">tiny Project Manager</p>
      </div>
      <wa-card>
        <form method="post" action="/login" class="wa-stack wa-gap-l">
          <h1 class="wa-heading-l">Log in</h1>
          ${error ? html`<wa-callout variant="danger" size="s">${icon("triangle-exclamation", { slot: "icon" })}${error}</wa-callout>` : ""}
          <input type="hidden" name="next" value="${next}">
          <wa-input name="email" label="Email or username" value="${email}" autocomplete="username" required autofocus></wa-input>
          <wa-input name="password" type="password" label="Password" autocomplete="current-password" password-toggle required></wa-input>
          <wa-button type="submit" variant="brand">Log in</wa-button>
        </form>
      </wa-card>
    </section>`,
  });
}

export const authRoutes = new Hono();

authRoutes.get("/login", async (c) => {
  const next = safeRedirectPath(c.req.query("next"), "/projects");
  if (await currentUser(c)) return c.redirect(next);
  return c.html(loginPage(next));
});

authRoutes.post("/login", async (c) => {
  const form = await c.req.parseBody();
  const email = String(form.email ?? "").trim();
  const password = String(form.password ?? "");
  const next = safeRedirectPath(form.next, "/projects");

  const user = email ? await findUserByEmail(email) : null;
  const ok = user ? await checkPassword(user, password) : (await dummyVerify(password), false);
  if (!user || !ok) {
    return c.html(loginPage(next, "Wrong email or password.", email), 401);
  }
  await startSession(c, user.id);
  return c.redirect(next);
});

authRoutes.post("/logout", async (c) => {
  await endSession(c);
  return c.redirect("/login");
});

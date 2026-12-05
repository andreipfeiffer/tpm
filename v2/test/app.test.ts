// HTTP-level tests: the real app and database, without a browser.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { closeDatabase, prepareDatabase, seed, TEST_EMAIL, TEST_PASSWORD } from "./helpers.ts";

await prepareDatabase();
const { createApp } = await import("../src/app.ts");
const { pool } = await import("../src/db/client.ts");
const app = createApp();
const ORIGIN = "http://localhost";

function form(data: Record<string, string>) {
  return new URLSearchParams(data).toString();
}

async function post(path: string, data: Record<string, string>, cookie = "") {
  return app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: ORIGIN, Cookie: cookie },
    body: form(data),
  });
}

async function login(): Promise<string> {
  const res = await post("/login", { email: TEST_EMAIL, password: TEST_PASSWORD, next: "/projects" });
  assert.equal(res.status, 302);
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!cookie?.startsWith("tpm_session=")) throw new Error("no session cookie");
  return cookie;
}

async function get(path: string, cookie: string) {
  return app.request(path, { headers: { Cookie: cookie } });
}

describe("app", () => {
  before(prepareDatabase);
  beforeEach(async () => {
    await seed();
  });
  after(closeDatabase);

  describe("auth", () => {
    it("sends anonymous visitors to the login page", async () => {
      const res = await app.request("/projects?status=paid");
      assert.equal(res.status, 302);
      assert.equal(res.headers.get("location"), "/login?next=%2Fprojects%3Fstatus%3Dpaid");
    });

    it("rejects a wrong password", async () => {
      const res = await post("/login", { email: TEST_EMAIL, password: "nope" });
      assert.equal(res.status, 401);
      assert.match(await res.text(), /Wrong email or password/);
    });

    it("logs in, stores only a hash of the token, and logs out", async () => {
      const cookie = await login();
      const token = cookie.split("=")[1] ?? "";
      const [rows] = await pool.query<any[]>("SELECT id FROM sessions");
      assert.equal(rows.length, 1);
      assert.notEqual(rows[0].id, token);
      assert.equal((await get("/projects", cookie)).status, 200);

      const out = await post("/logout", {}, cookie);
      assert.equal(out.status, 302);
      assert.equal((await get("/projects", cookie)).status, 302);
    });

    it("never redirects to another site after login", async () => {
      const res = await post("/login", { email: TEST_EMAIL, password: TEST_PASSWORD, next: "//evil.example" });
      assert.equal(res.headers.get("location"), "/projects");
    });

    it("blocks form posts from other sites", async () => {
      const cookie = await login();
      const res = await app.request("/projects/1/delete", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: "https://evil.example", Cookie: cookie },
        body: "",
      });
      assert.equal(res.status, 403);
    });

    it("upgrades a v1 password hash on login", async () => {
      await pool.query("UPDATE users SET password_hash = 'legacy$LT0hfxmHEga78c281577462b86d5359d3e59bea994'");
      const res = await post("/login", { email: TEST_EMAIL, password: "asdasd" });
      assert.equal(res.status, 302);
      const [rows] = await pool.query<any[]>("SELECT password_hash FROM users");
      assert.match(rows[0].password_hash, /^scrypt\$/);
    });
  });

  describe("projects", () => {
    it("shows the active tab with counts", async () => {
      const html = await (await get("/projects", await login())).text();
      assert.match(html, /Active <wa-badge[^>]*>17</);
      assert.match(html, /Paid <wa-badge[^>]*>25</);
      assert.match(html, /Showing 1–17 of 17 projects/);
    });

    it("paginates a status tab", async () => {
      const cookie = await login();
      const page2 = await (await get("/projects?status=paid&page=2", cookie)).text();
      assert.match(page2, /Showing 21–25 of 25 projects/);
      // newest status change first: page 2 holds the 5 oldest paid projects
      const names = [...page2.matchAll(/class="app-title-link"[^>]*>(Project \d+)</g)].map((m) => m[1]);
      assert.equal(names.length, 5);
    });

    it("creates a project with a new client and logs its status", async () => {
      const cookie = await login();
      const res = await post(
        "/projects",
        { name: "Website", clientName: "Umbrella", status: "started", days: "4", priceEstimated: "900", priceFinal: "", dateAdded: "2026-12-01", dateEstimated: "2026-12-20", description: "" },
        cookie,
      );
      assert.equal(res.status, 302);
      const id = Number(res.headers.get("location")?.split("/").pop());
      const [[project]] = await pool.query<any[]>(
        "SELECT p.status, c.name AS client FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.id = ?",
        [id],
      );
      assert.deepEqual({ ...project }, { status: "started", client: "Umbrella" });
      const [log] = await pool.query<any[]>("SELECT status FROM project_status_log WHERE project_id = ?", [id]);
      assert.deepEqual(log.map((r) => r.status), ["started"]);
    });

    it("re-renders the form with errors", async () => {
      const res = await post("/projects", { name: "", status: "started", days: "x" }, await login());
      assert.equal(res.status, 422);
      assert.match(await res.text(), /Give the project a name/);
    });

    it("changes status, updates the status date and history", async () => {
      const cookie = await login();
      const res = await post("/projects/30/status", { status: "finished", back: "/projects?page=1" }, cookie);
      assert.equal(res.headers.get("location"), "/projects?page=1");
      const [[row]] = await pool.query<any[]>("SELECT status, status_changed_at > NOW() - INTERVAL 1 MINUTE AS fresh FROM projects WHERE id = 30");
      assert.deepEqual({ ...row }, { status: "finished", fresh: 1 });
      const [log] = await pool.query<any[]>("SELECT status FROM project_status_log WHERE project_id = 30 ORDER BY id");
      assert.deepEqual(log.map((r) => r.status), ["on hold", "finished"]);
    });

    it("soft-deletes a project", async () => {
      const cookie = await login();
      await post("/projects/30/delete", { back: "/projects/30" }, cookie);
      const [[row]] = await pool.query<any[]>("SELECT deleted_at IS NOT NULL AS gone FROM projects WHERE id = 30");
      assert.equal(row.gone, 1);
      assert.equal((await get("/projects/30", cookie)).status, 404);
    });

    it("hides other users' projects", async () => {
      await pool.query("INSERT INTO users (id, email, password_hash) VALUES (2, 'other@example.com', 'x')");
      await pool.query("UPDATE projects SET user_id = 2 WHERE id = 30");
      const cookie = await login();
      assert.equal((await get("/projects/30", cookie)).status, 404);
      assert.equal((await post("/projects/30/status", { status: "paid" }, cookie)).status, 404);
    });
  });

  describe("clients", () => {
    it("lists clients with their project counts", async () => {
      const html = await (await get("/clients", await login())).text();
      // 45 projects spread over 3 clients
      assert.match(html, /Acme<\/a><\/td>\s*<td class="app-cell-num">15</);
    });

    it("searches client names as JSON", async () => {
      const res = await get("/clients/search?q=glo", await login());
      assert.deepEqual(await res.json(), [{ id: 2, name: "Globex" }]);
    });

    it("deleting a client keeps its projects, without a client", async () => {
      const cookie = await login();
      await post("/clients/1/delete", {}, cookie);
      const [[row]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM projects WHERE client_id IS NULL AND deleted_at IS NULL");
      assert.equal(row.n, 15);
    });
  });

  describe("reports", () => {
    it("shows yearly income from paid projects", async () => {
      const html = await (await get("/reports?tab=year", await login())).text();
      // paid projects 1..25: odd ids at the estimate (100*i), even ids at the final price (100*i+50)
      let total = 0;
      for (let i = 1; i <= 25; i += 1) total += i % 2 ? 100 * i : 100 * i + 50;
      assert.match(html, new RegExp(`<b>${total.toLocaleString("en-US")}</b>`));
    });

    it("lists one month's paid projects", async () => {
      const html = await (await get("/reports/month/2024-01", await login())).text();
      assert.match(html, /Paid in January 2024/);
      assert.match(html, /Showing 1–3 of 3 projects/);
    });
  });

  describe("date separators", () => {
    const separatorsIn = (html: string) => [...html.matchAll(/class="app-separator"><td colspan="6"><span>from ([^<]+)</g)].map((m) => m[1]);

    it("draws the user's separators in the active list", async () => {
      // seeded deadlines run from January to September 2027, so the default 1 January draws nothing
      const cookie = await login();
      assert.deepEqual(separatorsIn(await (await get("/projects", cookie)).text()), []);
      await post("/settings/separators", { date: "2025-05-12", repeat: "yearly" }, cookie);
      assert.deepEqual(separatorsIn(await (await get("/projects", cookie)).text()), ["12 May 2027"]);
    });

    it("adds a single date and a recurring one, and removes them", async () => {
      const cookie = await login();
      await post("/settings/separators", { date: "2027-03-01", repeat: "once" }, cookie);
      await post("/settings/separators", { date: "2025-08-01", repeat: "yearly" }, cookie);
      let html = await (await get("/projects", cookie)).text();
      assert.deepEqual(separatorsIn(html), ["01 March 2027", "01 August 2027"]);

      const settings = await (await get("/settings", cookie)).text();
      assert.match(settings, /1 March 2027 <wa-tag[^>]*>once</);
      assert.match(settings, /1 August <wa-tag[^>]*>every year</);

      const [rows] = await pool.query<any[]>("SELECT id FROM date_separators WHERE month = 3 AND year = 2027");
      await post(`/settings/separators/${rows[0].id}/delete`, {}, cookie);
      html = await (await get("/projects", cookie)).text();
      assert.deepEqual(separatorsIn(html), ["01 August 2027"]);
    });

    it("refuses duplicates and invalid dates", async () => {
      const cookie = await login();
      await post("/settings/separators", { date: "2030-01-01", repeat: "yearly" }, cookie);
      await post("/settings/separators", { date: "2027-02-30", repeat: "once" }, cookie);
      const [[row]] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM date_separators");
      assert.equal(row.n, 1);
    });

    it("can't remove another user's separator", async () => {
      await pool.query("INSERT INTO users (id, email, password_hash) VALUES (2, 'other@example.com', 'x')");
      await pool.query("INSERT INTO date_separators (id, user_id, month, day) VALUES (99, 2, 3, 3)");
      const res = await post("/settings/separators/99/delete", {}, await login());
      assert.equal(res.status, 404);
    });
  });

  describe("settings", () => {
    it("changes the password after checking the current one", async () => {
      const cookie = await login();
      await post("/settings/password", { current: "wrong", password: "new-password-1", confirm: "new-password-1" }, cookie);
      await post("/settings/password", { current: TEST_PASSWORD, password: "new-password-1", confirm: "new-password-1" }, cookie);
      const res = await post("/login", { email: TEST_EMAIL, password: "new-password-1" });
      assert.equal(res.status, 302);
    });
  });
});

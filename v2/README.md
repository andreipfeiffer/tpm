# tPM v2 (tiny Project Manager)

A server-rendered rewrite of tPM. There is no build step: Node runs the TypeScript files directly.

| Area | Choice |
|---|---|
| Runtime | Node 26. It strips TypeScript types at runtime; `tsc` only type-checks (`npm run check`) |
| Web | [Hono](https://hono.dev) on `@hono/node-server`, pages written with Hono's `html` tagged templates |
| UI | [Web Awesome](https://webawesome.com) components and the Chart.js browser build, both served from `node_modules` |
| Browser JS | `public/js/*.js`: plain JS with JSDoc types, checked by `tsc` |
| Database | MySQL 8, accessed with Drizzle ORM and `mysql2`; SQL migrations live in `migrations/` |
| Auth | scrypt from `node:crypto`; sessions in a MySQL table (the cookie holds a random token, the table stores its SHA-256) |
| Tests | `node:test` (`npm test`) and Playwright (`npm run test:e2e`) |

Because nothing is transpiled, only *erasable* TypeScript is allowed: no `enum`, `namespace` or constructor parameter properties, and imports keep their `.ts` extension. `tsconfig.json` enforces this with `erasableSyntaxOnly`. Fixed lists such as statuses are `const` arrays (see `src/lib/statuses.ts`).

## Run it locally

```bash
nvm use                      # Node 26, from .nvmrc
npm install
docker run -d --name tpm-mysql8 -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=tpm_v2 -p 3317:3306 mysql:8.4
cp .env.example .env         # adjust if needed
npm run db:migrate           # create the tables
npm run user:create -- --email you@example.com
npm run dev                  # http://localhost:3003, restarts on changes
```

To work with real data instead, load a v1 dump into a separate MySQL/MariaDB, point `SOURCE_DATABASE_URL` at it and run `npm run migrate-data` (see below).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` / `npm start` | Runs the server (with `--watch` in dev) |
| `npm run check` | Type-checks the server code and the browser scripts |
| `npm test` | Unit and HTTP tests on `tpm_v2_test` (`.env.test`); includes the migration test when a v1 database is reachable |
| `npm run test:e2e` | Playwright browser tests (starts its own server on port 3013) |
| `npm run db:generate` | After changing `src/db/schema.ts`: writes a new SQL migration into `migrations/` |
| `npm run db:migrate` | Applies pending migrations to `DATABASE_URL` |
| `npm run migrate-data [-- --dry-run]` | Copies the v1 database into v2 (see below) |
| `npm run user:create -- --email …` | Creates a user (there is no sign-up page) |

## Moving the live data from v1

`scripts/migrate-data.ts` reads the old database (`SOURCE_DATABASE_URL`, read only) and fills `DATABASE_URL` (`tpm_v2`):

- It first applies the schema migrations, then empties and refills the v2 tables **inside one transaction**.
- Afterwards it compares v1 and v2 on: row counts, price totals per user, projects per user and status, soft-deleted rows, "paid" changes per month, and projects per client. If any check fails, everything is rolled back and the script exits with an error.
- Running it again starts over, so it is safe to repeat. `--dry-run` does all the work and then rolls back.

What changes on the way:

| v1 | v2 |
|---|---|
| `users.password` (salt + MD5) | `password_hash = "legacy$…"`; replaced with scrypt at the user's next login |
| `settings.currency` | `users.currency` |
| `sessionID`, `isLogged`, Google tokens, `googleEventId` | dropped |
| `idClient = 0` | `client_id = NULL`, with a real foreign key |
| `isDeleted = 1` | `deleted_at` = time of the migration (v1 never stored when) |
| `'0000-00-00 …'` dates | `NULL` |
| `projects_status_log` | `project_status_log` (no `idUser`, it comes from the project) |
| nothing | `projects.status_changed_at`, taken from the history; used to sort and paginate archived lists |
| 1 January and 12 May separators, hard-coded | one `date_separators` row per user (1 January, every year), editable in Settings |
| `error_log` | not migrated (errors now go to the server log) |

Against the provided dump: 4 users, 1,135 clients, 2,537 projects and 9,822 status changes were copied with every check passing. Yearly report totals match v1 exactly (`test/migration.test.ts`).

## Go-live runbook

1. **Back up v1:** `mysqldump --single-transaction tpm > tpm-v1-$(date +%F).sql`
2. **Install MySQL 8** (or use an existing server) and create the database and a user:
   ```sql
   CREATE DATABASE tpm_v2 CHARACTER SET utf8mb4;
   CREATE USER 'tpm'@'localhost' IDENTIFIED BY '…';
   GRANT ALL ON tpm_v2.* TO 'tpm'@'localhost';
   ```
   MySQL 8 logs users in with `caching_sha2_password`, which needs TLS or the server's RSA key. On a single host, either connect over TLS or set `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` (the key-substitution risk this setting allows only exists on an untrusted network path).
3. **Deploy the code** to `/srv/tpm/v2`, then run `npm ci --omit=dev`. `drizzle-kit`, TypeScript and Playwright are dev-only.
4. **Write `/srv/tpm/v2/.env`** from `.env.example`: `DATABASE_URL`, `SOURCE_DATABASE_URL`, `PORT`, `APP_TZ=Europe/Bucharest`, `COOKIE_SECURE=true`.
5. **Rehearse:** `npm run migrate-data -- --dry-run` must end with "Dry run passed".
6. **Stop v1** (`sudo service upsidedown.ro.tpm stop`) so no changes come in during the copy.
7. **Migrate:** `npm run migrate-data`.
8. **Start v2:** install `deploy/tpm.service`, then `sudo systemctl enable --now tpm`. Point the reverse proxy at the new port. `GET /health` returns `ok`.
9. **Check:** log in (the old password works and is upgraded), open Projects, Clients and Reports.
10. **Roll back** if needed: stop `tpm` and start `upsidedown.ro.tpm` again. The v1 database was never written to.

## Conventions

- **Icons:** always `icon("name")` from `src/views/icons.ts`, never `<wa-icon name="…">`. The icons are one cached SVG sprite (`/static/icons.svg`) drawn with `<svg><use>`, so they paint with the page; `<wa-icon>` fetches each SVG with JavaScript after the first paint (from Font Awesome's CDN by default), which makes icons blink on every page load. To add one, put its Font Awesome Free (solid) name in `ICON_NAMES`.
- **Styles and scripts:** every page loads two files, `public/css/app.css` and `public/js/main.js`, which the server bundles with Web Awesome and minifies when it starts (`src/views/bundles.ts`), then serves at hashed URLs cached for a year. Don't link Web Awesome's files directly: they are ~130 separate requests. A new Web Awesome component goes in `public/js/components.js`. Page-specific scripts (the reports charts) stay separate under `/static`.

## Behaviour carried over from v1

- **Statuses:** on hold, started, almost done, finished, paid, cancelled. The default "Active" tab shows the first three, sorted by nearest deadline. The other tabs are sorted by the most recent status change.
- **Work days left:** weekdays up to and including the deadline. Today stops counting at 14:00.
- **Warnings:**
  - "on hold" projects turn amber when the work days left are no more than the estimate, and red when the deadline has passed;
  - "finished" projects turn amber after 7 days unpaid, and red after 30.
- **Separators:** the active list shows a divider ("from 1 January 2027") between deadlines. Each user manages them in Settings: a date that recurs every year, or a single date. Everyone starts with 1 January, every year. When several fall between two rows, the divider shows the latest; a recurring 29 February appears only in leap years.
- **Reports:**
  - a project counts in the month of its latest "paid" change, at the final price (or the estimate when there is none);
  - months are grouped in `APP_TZ`;
  - every long list is paginated, and the month table shows one year per page.
- **Deleting a client** keeps its projects, without a client.

Removed: the status page (socket.io), Google Calendar sync and Google login, and Redis.

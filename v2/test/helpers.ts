// Test database setup: DATABASE_URL comes from .env.test (tpm_v2_test).
import mysql from "mysql2/promise";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { hashPassword } from "../src/auth/passwords.ts";

export const TEST_EMAIL = "test@example.com";
export const TEST_PASSWORD = "correct horse battery";

const allowPublicKeyRetrieval = process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true";

/** Creates the test database if needed and applies the migrations. */
export async function prepareDatabase(): Promise<void> {
  const url = new URL(process.env.DATABASE_URL ?? "");
  const name = url.pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error(`Refusing to use ${name}: test databases must end in _test`);
  url.pathname = "/";
  const admin = await mysql.createConnection({ uri: url.toString(), allowPublicKeyRetrieval });
  await admin.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4`);
  await admin.end();
  const { db } = await import("../src/db/client.ts");
  await migrate(db, { migrationsFolder: new URL("../migrations", import.meta.url).pathname });
}

export async function clearTables(): Promise<void> {
  const { pool } = await import("../src/db/client.ts");
  for (const table of ["sessions", "date_separators", "project_status_log", "projects", "clients", "users"]) {
    await pool.query(`DELETE FROM \`${table}\``);
  }
}

/**
 * One user with 3 clients and 45 projects:
 * 25 paid (for pagination and reports), 12 on hold, 5 started, 3 finished.
 */
export async function seed(): Promise<{ userId: number; clientIds: number[] }> {
  const { pool } = await import("../src/db/client.ts");
  await clearTables();
  await pool.query("INSERT INTO users (id, email, password_hash, currency) VALUES (1, ?, ?, 'EUR')", [
    TEST_EMAIL,
    await hashPassword(TEST_PASSWORD),
  ]);
  await pool.query("INSERT INTO date_separators (user_id, month, day) VALUES (1, 1, 1)");
  await pool.query(
    "INSERT INTO clients (id, user_id, name) VALUES (1, 1, 'Acme'), (2, 1, 'Globex'), (3, 1, 'Initech')",
  );
  const projects: unknown[][] = [];
  const log: unknown[][] = [];
  for (let i = 1; i <= 45; i += 1) {
    const status = i <= 25 ? "paid" : i <= 37 ? "on hold" : i <= 42 ? "started" : "finished";
    const changedAt = `2024-${String(((i - 1) % 12) + 1).padStart(2, "0")}-15 10:00:00`;
    projects.push([
      i,
      1,
      (i % 3) + 1,
      `Project ${String(i).padStart(2, "0")}`,
      status,
      2,
      100 * i,
      i % 2 ? 0 : 100 * i + 50,
      "2024-01-01",
      status === "paid" ? null : `2027-0${(i % 9) + 1}-10`,
      changedAt,
    ]);
    log.push([i, status, changedAt]);
  }
  await pool.query(
    "INSERT INTO projects (id, user_id, client_id, name, status, days, price_estimated, price_final, date_added, date_estimated, status_changed_at) VALUES ?",
    [projects],
  );
  await pool.query("INSERT INTO project_status_log (project_id, status, changed_at) VALUES ?", [log]);
  return { userId: 1, clientIds: [1, 2, 3] };
}

export async function closeDatabase(): Promise<void> {
  const { pool } = await import("../src/db/client.ts");
  await pool.end();
}

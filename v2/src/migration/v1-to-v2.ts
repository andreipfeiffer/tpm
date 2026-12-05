// Copies the v1 `tpm` database (MySQL 5.5 schema) into the v2 schema.
// The source is only read. The target tables are emptied and refilled inside one
// transaction, so the script can be re-run, and a failed check rolls everything back.
import { DEFAULT_SEPARATORS } from "../lib/separators.ts";
import mysql from "mysql2/promise";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { isStatus, isCurrency } from "../lib/statuses.ts";

export type MigrationOptions = {
  sourceUrl: string;
  targetUrl: string;
  dryRun?: boolean;
  allowPublicKeyRetrieval?: boolean;
  log?: (line: string) => void;
};

export type MigrationReport = {
  migratedAt: string;
  counts: Record<string, { source: number; target: number; skipped: number }>;
  warnings: string[];
  checks: { name: string; ok: boolean; detail: string }[];
  ok: boolean;
  dryRun: boolean;
};

const BATCH = 500;

type V1User = RowDataPacket & {
  id: number;
  email: string;
  password: string;
  dateCreated: string;
  dateLastActive: string | null;
};
type V1Client = RowDataPacket & {
  id: number;
  idUser: number;
  name: string;
  description: string;
  dateCreated: string;
  isDeleted: number;
};
type V1Project = RowDataPacket & {
  id: number;
  idUser: number;
  idClient: number;
  name: string;
  status: string;
  days: number;
  priceEstimated: number;
  priceFinal: number;
  dateAdded: string;
  dateEstimated: string | null;
  description: string;
  isDeleted: number;
};
type V1StatusLog = RowDataPacket & {
  id: number | null;
  idProject: number;
  status: string;
  date: string;
};

function openPool(url: string, allowPublicKeyRetrieval: boolean): Pool {
  // dateStrings keeps every DATE/TIMESTAMP as the exact text MySQL stores,
  // and the UTC session time zone means TIMESTAMP text is UTC on both sides.
  const pool = mysql.createPool({
    uri: url,
    dateStrings: true,
    timezone: "Z",
    connectionLimit: 2,
    charset: "utf8mb4",
    allowPublicKeyRetrieval,
  });
  pool.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return pool;
}

function isZeroDate(value: string | null | undefined): boolean {
  return !value || value.startsWith("0000-00-00");
}

function sameDatabase(a: string, b: string): boolean {
  const ua = new URL(a);
  const ub = new URL(b);
  const port = (u: URL) => u.port || "3306";
  return ua.hostname === ub.hostname && port(ua) === port(ub) && ua.pathname === ub.pathname;
}

async function insertBatches(
  conn: PoolConnection,
  table: string,
  columns: string[],
  rows: unknown[][],
): Promise<void> {
  const cols = columns.map((c) => `\`${c}\``).join(", ");
  for (let i = 0; i < rows.length; i += BATCH) {
    await conn.query(`INSERT INTO \`${table}\` (${cols}) VALUES ?`, [rows.slice(i, i + BATCH)]);
  }
}

export async function migrateV1ToV2(options: MigrationOptions): Promise<MigrationReport> {
  const log = options.log ?? (() => {});
  const allowKey = options.allowPublicKeyRetrieval ?? false;
  if (sameDatabase(options.sourceUrl, options.targetUrl)) {
    throw new Error("Source and target point to the same database; refusing to run.");
  }

  const source = openPool(options.sourceUrl, allowKey);
  const target = openPool(options.targetUrl, allowKey);
  const report: MigrationReport = {
    migratedAt: "",
    counts: {},
    warnings: [],
    checks: [],
    ok: false,
    dryRun: options.dryRun ?? false,
  };

  try {
    const [[nowRow]] = await target.query<RowDataPacket[]>("SELECT UTC_TIMESTAMP() AS now");
    const migratedAt = String(nowRow?.now);
    report.migratedAt = migratedAt;

    // ---- read the source ------------------------------------------------------------
    const [v1Users] = await source.query<V1User[]>(
      "SELECT id, email, password, dateCreated, dateLastActive FROM users WHERE isDeleted = 0 ORDER BY id",
    );
    const [v1DeletedUsers] = await source.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM users WHERE isDeleted <> 0",
    );
    const [v1Settings] = await source.query<(RowDataPacket & { idUser: number; currency: string })[]>(
      "SELECT idUser, currency FROM settings",
    );
    const [v1Clients] = await source.query<V1Client[]>(
      "SELECT id, idUser, name, description, dateCreated, isDeleted FROM clients ORDER BY id",
    );
    const [v1Projects] = await source.query<V1Project[]>(
      "SELECT id, idUser, idClient, name, status, days, priceEstimated, priceFinal, dateAdded, dateEstimated, description, isDeleted FROM projects ORDER BY id",
    );
    const logHasId = await source
      .query<RowDataPacket[]>("SHOW COLUMNS FROM projects_status_log LIKE 'id'")
      .then(([rows]) => rows.length > 0);
    const [v1Log] = await source.query<V1StatusLog[]>(
      `SELECT ${logHasId ? "id" : "NULL AS id"}, idProject, status, date FROM projects_status_log ORDER BY date, ${logHasId ? "id" : "idProject"}`,
    );
    log(
      `Read source: ${v1Users.length} users, ${v1Clients.length} clients, ${v1Projects.length} projects, ${v1Log.length} status changes`,
    );
    const deletedUsers = Number(v1DeletedUsers[0]?.n ?? 0);
    if (deletedUsers > 0) {
      report.warnings.push(`${deletedUsers} deleted user(s) were not migrated, nor their data.`);
    }

    // ---- transform ------------------------------------------------------------------
    const currencyByUser = new Map<number, string>();
    for (const s of v1Settings) {
      const upper = String(s.currency ?? "").toUpperCase();
      if (isCurrency(upper)) {
        currencyByUser.set(s.idUser, upper);
      } else {
        report.warnings.push(`User ${s.idUser}: unknown currency "${s.currency}", set to RON.`);
      }
    }

    const userIds = new Set(v1Users.map((u) => u.id));
    const userRows = v1Users.map((u) => [
      u.id,
      u.email.trim(),
      `legacy$${u.password}`,
      currencyByUser.get(u.id) ?? "RON",
      isZeroDate(u.dateCreated) ? migratedAt : u.dateCreated,
      isZeroDate(u.dateLastActive) ? null : u.dateLastActive,
    ]);

    const clientOwner = new Map<number, number>();
    let skippedClients = 0;
    const clientRows: unknown[][] = [];
    for (const c of v1Clients) {
      if (!userIds.has(c.idUser)) {
        skippedClients += 1;
        continue;
      }
      clientOwner.set(c.id, c.idUser);
      clientRows.push([
        c.id,
        c.idUser,
        c.name.trim().slice(0, 255),
        c.description ?? "",
        isZeroDate(c.dateCreated) ? migratedAt : c.dateCreated,
        c.isDeleted ? migratedAt : null,
      ]);
    }
    if (skippedClients) report.warnings.push(`${skippedClients} client(s) of deleted/missing users skipped.`);

    // latest change per project, and latest change into the project's current status
    const lastChange = new Map<number, string>();
    const lastChangeByStatus = new Map<string, string>();
    const firstChange = new Map<number, string>();
    for (const l of v1Log) {
      if (isZeroDate(l.date)) continue;
      if (!firstChange.has(l.idProject)) firstChange.set(l.idProject, l.date);
      lastChange.set(l.idProject, l.date);
      lastChangeByStatus.set(`${l.idProject}|${l.status}`, l.date);
    }

    const projectIds = new Set<number>();
    let skippedProjects = 0;
    let clientsDetached = 0;
    let noHistory = 0;
    const projectRows: unknown[][] = [];
    for (const p of v1Projects) {
      if (!userIds.has(p.idUser)) {
        skippedProjects += 1;
        continue;
      }
      if (!isStatus(p.status)) {
        report.warnings.push(`Project ${p.id}: unknown status "${p.status}", skipped.`);
        skippedProjects += 1;
        continue;
      }
      let clientId: number | null = p.idClient || null;
      if (clientId !== null && clientOwner.get(clientId) !== p.idUser) {
        clientsDetached += 1;
        clientId = null;
      }
      const dateAdded = isZeroDate(p.dateAdded) ? migratedAt.slice(0, 10) : p.dateAdded;
      const statusChangedAt =
        lastChangeByStatus.get(`${p.id}|${p.status}`) ?? lastChange.get(p.id) ?? `${dateAdded} 00:00:00`;
      if (!lastChange.has(p.id)) noHistory += 1;
      projectIds.add(p.id);
      projectRows.push([
        p.id,
        p.idUser,
        clientId,
        p.name.trim().slice(0, 255),
        p.status,
        p.days,
        p.priceEstimated,
        p.priceFinal,
        dateAdded,
        isZeroDate(p.dateEstimated) ? null : p.dateEstimated,
        p.description ?? "",
        statusChangedAt,
        firstChange.get(p.id) ?? `${dateAdded} 00:00:00`,
        p.isDeleted ? migratedAt : null,
      ]);
    }
    if (skippedProjects) report.warnings.push(`${skippedProjects} project(s) skipped (see above).`);
    if (clientsDetached) {
      report.warnings.push(`${clientsDetached} project(s) pointed at a missing client; client removed.`);
    }
    if (noHistory) {
      report.warnings.push(
        `${noHistory} project(s) had no status history; their status date is the date they were added.`,
      );
    }

    let skippedLog = 0;
    const logRows: unknown[][] = [];
    for (const l of v1Log) {
      if (!projectIds.has(l.idProject) || !isStatus(l.status) || isZeroDate(l.date)) {
        skippedLog += 1;
        continue;
      }
      logRows.push(logHasId ? [l.id, l.idProject, l.status, l.date] : [l.idProject, l.status, l.date]);
    }
    if (skippedLog) {
      report.warnings.push(`${skippedLog} status change(s) for missing projects or with bad data skipped.`);
    }

    report.counts = {
      users: { source: v1Users.length, target: 0, skipped: 0 },
      clients: { source: v1Clients.length, target: 0, skipped: skippedClients },
      projects: { source: v1Projects.length, target: 0, skipped: skippedProjects },
      project_status_log: { source: v1Log.length, target: 0, skipped: skippedLog },
    };

    // ---- write ----------------------------------------------------------------------
    const conn = await target.getConnection();
    try {
      await conn.beginTransaction();
      // DELETE rather than TRUNCATE: TRUNCATE commits implicitly and would break rollback.
      for (const table of ["sessions", "date_separators", "project_status_log", "projects", "clients", "users"]) {
        await conn.query(`DELETE FROM \`${table}\``);
      }
      await insertBatches(
        conn,
        "users",
        ["id", "email", "password_hash", "currency", "created_at", "last_active_at"],
        userRows,
      );
      await insertBatches(
        conn,
        "clients",
        ["id", "user_id", "name", "description", "created_at", "deleted_at"],
        clientRows,
      );
      await insertBatches(
        conn,
        "projects",
        [
          "id",
          "user_id",
          "client_id",
          "name",
          "status",
          "days",
          "price_estimated",
          "price_final",
          "date_added",
          "date_estimated",
          "description",
          "status_changed_at",
          "created_at",
          "deleted_at",
        ],
        projectRows,
      );
      await insertBatches(
        conn,
        "project_status_log",
        logHasId ? ["id", "project_id", "status", "changed_at"] : ["project_id", "status", "changed_at"],
        logRows,
      );
      // v1 had its separators hard-coded; every user starts with the default (1 January), editable in Settings
      await insertBatches(
        conn,
        "date_separators",
        ["user_id", "month", "day", "year"],
        userRows.flatMap((u) => DEFAULT_SEPARATORS.map((sep) => [u[0], sep.month, sep.day, sep.year])),
      );
      log("Wrote target rows, running checks");

      // ---- verify -------------------------------------------------------------------
      const count = async (table: string) => {
        const [rows] = await conn.query<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM \`${table}\``);
        return Number(rows[0]?.n);
      };
      for (const [table, c] of Object.entries(report.counts)) {
        c.target = await count(table);
        const expected = c.source - c.skipped;
        report.checks.push({
          name: `row count: ${table}`,
          ok: c.target === expected,
          detail: `source ${c.source} - skipped ${c.skipped} = ${expected}, target ${c.target}`,
        });
      }

      const compare = async (name: string, sourceSql: string, targetSql: string) => {
        const [s] = await source.query<RowDataPacket[]>(sourceSql);
        const [t] = await conn.query<RowDataPacket[]>(targetSql);
        const norm = (rows: RowDataPacket[]) =>
          JSON.stringify(rows.map((r) => Object.values(r).map((v) => String(v))));
        const ok = norm(s) === norm(t);
        report.checks.push({ name, ok, detail: ok ? `${s.length} groups match` : `source ${norm(s)} vs target ${norm(t)}` });
      };
      const liveUsers = `idUser IN (SELECT id FROM users WHERE isDeleted = 0)`;
      await compare(
        "price totals per user (not deleted)",
        `SELECT idUser, COUNT(*), SUM(priceEstimated), SUM(priceFinal) FROM projects WHERE isDeleted = 0 AND ${liveUsers} GROUP BY idUser ORDER BY idUser`,
        "SELECT user_id, COUNT(*), SUM(price_estimated), SUM(price_final) FROM projects WHERE deleted_at IS NULL GROUP BY user_id ORDER BY user_id",
      );
      await compare(
        "projects per user and status",
        `SELECT idUser, CAST(status AS CHAR), COUNT(*) FROM projects WHERE isDeleted = 0 AND ${liveUsers} GROUP BY idUser, status ORDER BY idUser, CAST(status AS CHAR)`,
        "SELECT user_id, CAST(status AS CHAR), COUNT(*) FROM projects WHERE deleted_at IS NULL GROUP BY user_id, status ORDER BY user_id, CAST(status AS CHAR)",
      );
      await compare(
        "soft-deleted rows",
        `SELECT (SELECT COUNT(*) FROM clients WHERE isDeleted <> 0 AND ${liveUsers}), (SELECT COUNT(*) FROM projects WHERE isDeleted <> 0 AND ${liveUsers})`,
        "SELECT (SELECT COUNT(*) FROM clients WHERE deleted_at IS NOT NULL), (SELECT COUNT(*) FROM projects WHERE deleted_at IS NOT NULL)",
      );
      await compare(
        "paid status changes per month",
        `SELECT LEFT(date, 7), COUNT(*) FROM projects_status_log WHERE status = 'paid' AND idProject IN (SELECT id FROM projects WHERE ${liveUsers}) GROUP BY LEFT(date, 7) ORDER BY 1`,
        "SELECT LEFT(CAST(changed_at AS CHAR), 7), COUNT(*) FROM project_status_log WHERE status = 'paid' GROUP BY 1 ORDER BY 1",
      );
      await compare(
        "projects per client",
        `SELECT p.idClient, COUNT(*) FROM projects p JOIN clients c ON c.id = p.idClient AND c.idUser = p.idUser WHERE p.idUser IN (SELECT id FROM users WHERE isDeleted = 0) GROUP BY p.idClient ORDER BY p.idClient`,
        "SELECT client_id, COUNT(*) FROM projects WHERE client_id IS NOT NULL GROUP BY client_id ORDER BY client_id",
      );

      report.ok = report.checks.every((c) => c.ok);
      if (report.ok && !report.dryRun) {
        await conn.commit();
      } else {
        await conn.rollback();
      }
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
    return report;
  } finally {
    await Promise.all([source.end(), target.end()]);
  }
}

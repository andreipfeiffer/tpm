// Runs the v1 → v2 migration against a real v1 database (SOURCE_DATABASE_URL, e.g. your dump
// loaded into Docker) and checks it against the source. Skipped when no v1 database is reachable.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { closeDatabase, prepareDatabase } from "./helpers.ts";
import { migrateV1ToV2 } from "../src/migration/v1-to-v2.ts";

const sourceUrl = process.env.SOURCE_DATABASE_URL ?? "";
const targetUrl = process.env.DATABASE_URL ?? "";
const allowPublicKeyRetrieval = process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true";

async function reachable(url: string): Promise<boolean> {
  if (!url) return false;
  try {
    const conn = await mysql.createConnection({ uri: url, connectTimeout: 2000 });
    await conn.end();
    return true;
  } catch {
    return false;
  }
}
const skip = (await reachable(sourceUrl)) ? false : "no v1 database at SOURCE_DATABASE_URL";

describe("v1 → v2 migration", { skip }, () => {
  let source: mysql.Connection;
  let target: mysql.Connection;

  before(async () => {
    await prepareDatabase();
    source = await mysql.createConnection({ uri: sourceUrl, dateStrings: true, timezone: "Z" });
    target = await mysql.createConnection({ uri: targetUrl, dateStrings: true, timezone: "Z", allowPublicKeyRetrieval });
    await source.query("SET time_zone = '+00:00'");
    await target.query("SET time_zone = '+00:00'");
  });
  after(async () => {
    await source?.end();
    await target?.end();
    await closeDatabase();
  });

  it("dry run passes its checks and writes nothing", async () => {
    const snapshot = async () => {
      const [[row]] = await target.query<RowDataPacket[]>(
        "SELECT (SELECT COUNT(*) FROM users) AS u, (SELECT COUNT(*) FROM projects) AS p, (SELECT COUNT(*) FROM project_status_log) AS l",
      );
      return JSON.stringify(row);
    };
    const before = await snapshot();
    const report = await migrateV1ToV2({ sourceUrl, targetUrl, dryRun: true, allowPublicKeyRetrieval });
    assert.ok(report.ok, JSON.stringify(report.checks.filter((c) => !c.ok)));
    assert.equal(await snapshot(), before);
  });

  it("copies everything and passes its checks", async () => {
    const report = await migrateV1ToV2({ sourceUrl, targetUrl, allowPublicKeyRetrieval });
    assert.ok(report.ok, JSON.stringify(report.checks.filter((c) => !c.ok)));
    for (const [table, c] of Object.entries(report.counts)) {
      assert.equal(c.target, c.source - c.skipped, table);
    }
  });

  it("is safe to run twice", async () => {
    const report = await migrateV1ToV2({ sourceUrl, targetUrl, allowPublicKeyRetrieval });
    assert.ok(report.ok);
  });

  it("keeps ids, prices, statuses and soft deletes", async () => {
    const [v1] = await source.query<RowDataPacket[]>(
      "SELECT id, idClient, name, status, priceEstimated, priceFinal, dateEstimated, isDeleted FROM projects ORDER BY id",
    );
    const [v2] = await target.query<RowDataPacket[]>(
      "SELECT id, client_id, name, CAST(status AS CHAR) AS status, price_estimated, price_final, date_estimated, deleted_at IS NOT NULL AS deleted FROM projects ORDER BY id",
    );
    assert.equal(v2.length, v1.length);
    v1.forEach((a, i) => {
      const b = v2[i]!;
      assert.equal(b.id, a.id);
      assert.equal(b.client_id, a.idClient || null);
      assert.equal(b.name, String(a.name).trim());
      assert.equal(b.status, a.status);
      assert.equal(b.price_estimated, a.priceEstimated);
      assert.equal(b.price_final, a.priceFinal);
      assert.equal(b.date_estimated, a.dateEstimated);
      assert.equal(Number(b.deleted), a.isDeleted ? 1 : 0);
    });
  });

  it("gives the same yearly report totals as v1 (UTC months)", async () => {
    // v1 counted a project in the month of its latest "paid" change, at priceFinal or else priceEstimated
    const [v1] = await source.query<RowDataPacket[]>(`
      SELECT idUser, LEFT(d, 4) AS y, COUNT(*) AS n, SUM(IF(priceFinal > 0, priceFinal, priceEstimated)) AS total FROM (
        SELECT p.id, p.idUser, p.priceFinal, p.priceEstimated, MAX(l.date) AS d
        FROM projects p JOIN projects_status_log l ON l.idProject = p.id AND l.status = 'paid'
        WHERE p.isDeleted = 0 AND p.status = 'paid' GROUP BY p.id) x
      GROUP BY idUser, y ORDER BY idUser, y`);
    const { paidProjects, totalsByMonth, totalsByYear } = await import("../src/data/reports.ts");
    const users = [...new Set(v1.map((r) => Number(r.idUser)))];
    const v2: { idUser: number; y: string; n: number; total: number }[] = [];
    for (const userId of users) {
      for (const year of totalsByYear(totalsByMonth(await paidProjects(userId), "UTC"))) {
        if (year.count) v2.push({ idUser: userId, y: year.year, n: year.count, total: year.total });
      }
    }
    assert.deepEqual(
      v2,
      v1.map((r) => ({ idUser: Number(r.idUser), y: String(r.y), n: Number(r.n), total: Number(r.total) })),
    );
  });

  it("gives every user the default separator", async () => {
    const [rows] = await target.query<RowDataPacket[]>(
      "SELECT u.id, GROUP_CONCAT(CONCAT(s.month, '-', s.day) ORDER BY s.month) AS seps FROM users u LEFT JOIN date_separators s ON s.user_id = u.id AND s.year IS NULL GROUP BY u.id",
    );
    for (const r of rows) assert.equal(r.seps, "1-1", `user ${r.id}`);
  });

  it("stores old passwords for rehash on login", async () => {
    const [rows] = await target.query<RowDataPacket[]>("SELECT password_hash FROM users");
    for (const r of rows) assert.match(String(r.password_hash), /^legacy\$/);
  });
});

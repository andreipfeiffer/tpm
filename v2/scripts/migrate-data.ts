// Copies the live v1 database into tpm_v2.
//   npm run migrate-data              (writes, after all checks pass)
//   npm run migrate-data -- --dry-run (does everything, then rolls back)
// Reads SOURCE_DATABASE_URL (v1, read only) and DATABASE_URL (v2 target).
import { parseArgs } from "node:util";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { migrateV1ToV2 } from "../src/migration/v1-to-v2.ts";

const { values } = parseArgs({ options: { "dry-run": { type: "boolean", default: false } } });
const sourceUrl = process.env.SOURCE_DATABASE_URL;
const targetUrl = process.env.DATABASE_URL;
if (!sourceUrl || !targetUrl) {
  console.error("Set SOURCE_DATABASE_URL (v1) and DATABASE_URL (v2 target).");
  process.exit(2);
}

// Bring the target schema up to date first.
const { db, pool } = await import("../src/db/client.ts");
await migrate(db, { migrationsFolder: new URL("../migrations", import.meta.url).pathname });
await pool.end();

const started = Date.now();
const report = await migrateV1ToV2({
  sourceUrl,
  targetUrl,
  dryRun: values["dry-run"],
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true",
  log: (line) => console.log(`- ${line}`),
});

console.log("\nRows:");
console.table(report.counts);
if (report.warnings.length) {
  console.log("Warnings:");
  for (const w of report.warnings) console.log(`  ! ${w}`);
}
console.log("\nChecks:");
for (const c of report.checks) console.log(`  ${c.ok ? "ok  " : "FAIL"} ${c.name}: ${c.detail}`);

const seconds = ((Date.now() - started) / 1000).toFixed(1);
if (!report.ok) {
  console.error(`\nChecks failed: nothing was written (rolled back). ${seconds}s`);
  process.exit(1);
}
console.log(
  report.dryRun
    ? `\nDry run passed: all changes rolled back. ${seconds}s`
    : `\nMigration committed at ${report.migratedAt} UTC. ${seconds}s`,
);

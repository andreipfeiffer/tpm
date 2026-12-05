// Applies the SQL migrations in ./migrations to DATABASE_URL.
import { migrate } from "drizzle-orm/mysql2/migrator";
import { db, pool } from "../src/db/client.ts";

await migrate(db, { migrationsFolder: new URL("../migrations", import.meta.url).pathname });
await pool.end();
console.log("Database schema is up to date.");

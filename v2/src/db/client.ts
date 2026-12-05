import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { config } from "../config.ts";
import * as schema from "./schema.ts";

export function createPool(url: string) {
  // Dates travel as UTC both ways; TIMESTAMP columns are stored in UTC by MySQL.
  const pool = mysql.createPool({
    uri: url,
    timezone: "Z",
    connectionLimit: 10,
    charset: "utf8mb4",
    // MySQL 8's caching_sha2_password needs TLS or the server key. Only for local Docker.
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === "true",
  });
  pool.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return pool;
}

export const pool = createPool(config.databaseUrl);
export const db = drizzle(pool, { schema, mode: "default" });
export type Db = typeof db;

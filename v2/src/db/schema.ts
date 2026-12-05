import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  date,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  smallint,
  text,
  timestamp,
  tinyint,
  varchar,
} from "drizzle-orm/mysql-core";
import { STATUSES } from "../lib/statuses.ts";

export const users = mysqlTable("users", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  // "scrypt$<salt hex>$<hash hex>", or "legacy$<v1 salt+md5>" until the next login
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  currency: varchar("currency", { length: 10 }).notNull().default("RON"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastActiveAt: timestamp("last_active_at"),
});

export const sessions = mysqlTable(
  "sessions",
  {
    // sha256 of the random token stored in the cookie, so a DB leak doesn't leak sessions
    id: char("id", { length: 64 }).primaryKey(),
    userId: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);

export const clients = mysqlTable(
  "clients",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    userId: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description").notNull().default(sql`('')`),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    deletedAt: timestamp("deleted_at"),
  },
  (t) => [index("clients_user_name_idx").on(t.userId, t.deletedAt, t.name)],
);

export const projects = mysqlTable(
  "projects",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    userId: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: int("client_id", { unsigned: true }).references(() => clients.id, {
      onDelete: "set null",
    }),
    name: varchar("name", { length: 255 }).notNull(),
    status: mysqlEnum("status", STATUSES).notNull().default("on hold"),
    days: smallint("days", { unsigned: true }).notNull().default(0),
    priceEstimated: int("price_estimated", { unsigned: true }).notNull().default(0),
    priceFinal: int("price_final", { unsigned: true }).notNull().default(0),
    dateAdded: date("date_added", { mode: "string" }).notNull(),
    dateEstimated: date("date_estimated", { mode: "string" }),
    description: text("description").notNull().default(sql`('')`),
    // when the current status was set; lets archived lists sort and paginate without a join
    statusChangedAt: timestamp("status_changed_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    deletedAt: timestamp("deleted_at"),
  },
  (t) => [
    index("projects_user_status_idx").on(t.userId, t.deletedAt, t.status),
    index("projects_client_idx").on(t.clientId),
  ],
);

export const projectStatusLog = mysqlTable(
  "project_status_log",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    projectId: int("project_id", { unsigned: true })
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    status: mysqlEnum("status", STATUSES).notNull(),
    changedAt: timestamp("changed_at").notNull().defaultNow(),
  },
  (t) => [
    index("status_log_project_idx").on(t.projectId, t.changedAt),
    index("status_log_status_idx").on(t.status, t.projectId),
  ],
);

// Lines drawn in the deadline-sorted project list ("from 1 January 2027").
// year NULL: every year on month/day; otherwise that one date.
export const dateSeparators = mysqlTable(
  "date_separators",
  {
    id: int("id", { unsigned: true }).autoincrement().primaryKey(),
    userId: int("user_id", { unsigned: true })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: tinyint("month", { unsigned: true }).notNull(),
    day: tinyint("day", { unsigned: true }).notNull(),
    year: smallint("year", { unsigned: true }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("date_separators_user_idx").on(t.userId, t.month, t.day)],
);

export type User = typeof users.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Project = typeof projects.$inferSelect;

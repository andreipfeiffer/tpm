import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { dateSeparators } from "../db/schema.ts";
import { DEFAULT_SEPARATORS, sameSeparator, type Separator } from "../lib/separators.ts";

export type StoredSeparator = Separator & { id: number };

/** Recurring ones first (by month/day), then single dates in date order. */
export async function listSeparators(userId: number): Promise<StoredSeparator[]> {
  return db
    .select({ id: dateSeparators.id, month: dateSeparators.month, day: dateSeparators.day, year: dateSeparators.year })
    .from(dateSeparators)
    .where(eq(dateSeparators.userId, userId))
    .orderBy(sql`${dateSeparators.year} IS NOT NULL`, asc(dateSeparators.year), asc(dateSeparators.month), asc(dateSeparators.day));
}

/** Adds a separator; returns false when the user already has the same one. */
export async function addSeparator(userId: number, separator: Separator): Promise<boolean> {
  const existing = await listSeparators(userId);
  if (existing.some((s) => sameSeparator(s, separator))) return false;
  await db.insert(dateSeparators).values({ userId, ...separator });
  return true;
}

/** Returns false when there was no such separator for this user. */
export async function deleteSeparator(userId: number, id: number): Promise<boolean> {
  const [result] = await db
    .delete(dateSeparators)
    .where(and(eq(dateSeparators.id, id), eq(dateSeparators.userId, userId)));
  return result.affectedRows > 0;
}

export async function addDefaultSeparators(userId: number): Promise<void> {
  await db.insert(dateSeparators).values(DEFAULT_SEPARATORS.map((s) => ({ userId, ...s })));
}

import { eq } from "drizzle-orm";
import { db } from "../db/client.ts";
import { users } from "../db/schema.ts";
import { hashPassword, verifyPassword } from "../auth/passwords.ts";
import { addDefaultSeparators } from "./separators.ts";

export async function findUserByEmail(email: string) {
  const [row] = await db.select().from(users).where(eq(users.email, email.trim())).limit(1);
  return row ?? null;
}

export async function findUserById(id: number) {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row ?? null;
}

export async function setPassword(userId: number, password: string): Promise<void> {
  await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, userId));
}

export async function createUser(email: string, password: string, currency = "RON"): Promise<number> {
  const [row] = await db
    .insert(users)
    .values({ email: email.trim(), passwordHash: await hashPassword(password), currency })
    .$returningId();
  if (!row) throw new Error("Insert returned no id");
  await addDefaultSeparators(row.id);
  return row.id;
}

/** Checks a password; upgrades a v1 (salt+MD5) or outdated hash to current scrypt on success. */
export async function checkPassword(user: { id: number; passwordHash: string }, password: string): Promise<boolean> {
  const { ok, needsRehash } = await verifyPassword(password, user.passwordHash);
  if (ok && needsRehash) {
    await setPassword(user.id, password);
  }
  return ok;
}

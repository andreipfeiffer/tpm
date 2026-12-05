import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { config } from "../config.ts";
import { db } from "../db/client.ts";
import { sessions, users } from "../db/schema.ts";

export const SESSION_COOKIE = "tpm_session";
const DAY_MS = 86_400_000;

export type SessionUser = { id: number; email: string; currency: string };
export type AppEnv = { Variables: { user: SessionUser } };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "Lax" as const,
    path: "/",
    expires,
  };
}

export async function startSession(c: Context, userId: number): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + config.sessionDays * DAY_MS);
  await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
  await db.update(users).set({ lastActiveAt: new Date() }).where(eq(users.id, userId));
  // Housekeeping: logins are rare enough to purge expired sessions here.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  setCookie(c, SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export async function endSession(c: Context): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

async function loadSession(c: Context): Promise<SessionUser | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const id = hashToken(token);
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      currency: users.currency,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;

  // Sliding expiry: renew once less than half of the lifetime is left.
  const remaining = row.expiresAt.getTime() - Date.now();
  if (remaining < (config.sessionDays * DAY_MS) / 2) {
    const expiresAt = new Date(Date.now() + config.sessionDays * DAY_MS);
    await db.update(sessions).set({ expiresAt }).where(eq(sessions.id, id));
    await db.update(users).set({ lastActiveAt: new Date() }).where(eq(users.id, row.id));
    setCookie(c, SESSION_COOKIE, token, cookieOptions(expiresAt));
  }
  return { id: row.id, email: row.email, currency: row.currency };
}

/** Lets the request through only with a valid session; otherwise sends it to /login. */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await loadSession(c);
  if (!user) {
    const wantsJson = c.req.header("accept")?.includes("application/json");
    if (wantsJson) return c.json({ error: "Not logged in" }, 401);
    const next_ = c.req.method === "GET" ? c.req.path + (new URL(c.req.url).search || "") : "/";
    return c.redirect(`/login?next=${encodeURIComponent(next_)}`);
  }
  c.set("user", user);
  await next();
};

export async function currentUser(c: Context): Promise<SessionUser | null> {
  return loadSession(c);
}

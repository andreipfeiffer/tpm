import { and, asc, count, eq, isNull, like, sql } from "drizzle-orm";
import { db, type Db } from "../db/client.ts";
import { clients, projects } from "../db/schema.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type ClientRow = { id: number; name: string; description: string; projectCount: number };

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const liveClients = (userId: number) => and(eq(clients.userId, userId), isNull(clients.deletedAt));

// Written out by hand: inside a subquery Drizzle leaves column names unqualified,
// so `id` would resolve to projects.id instead of clients.id.
const projectCount = sql<number>`(
  SELECT COUNT(*) FROM projects p WHERE p.client_id = clients.id AND p.deleted_at IS NULL
)`.mapWith(Number);

function searchFilter(userId: number, query: string) {
  const q = query.trim();
  return q ? and(liveClients(userId), like(clients.name, `%${escapeLike(q)}%`)) : liveClients(userId);
}

export async function countClients(userId: number, query = ""): Promise<number> {
  const [row] = await db.select({ n: count() }).from(clients).where(searchFilter(userId, query));
  return row?.n ?? 0;
}

export async function listClients(
  userId: number,
  query: string,
  limit: number,
  offset: number,
): Promise<ClientRow[]> {
  return db
    .select({ id: clients.id, name: clients.name, description: clients.description, projectCount })
    .from(clients)
    .where(searchFilter(userId, query))
    .orderBy(asc(clients.name), asc(clients.id))
    .limit(limit)
    .offset(offset);
}

/** For the project form's client field: name matches, best first. */
export async function searchClientNames(userId: number, query: string, limit = 8) {
  const q = query.trim();
  if (!q) return [];
  return db
    .select({ id: clients.id, name: clients.name })
    .from(clients)
    .where(and(liveClients(userId), like(clients.name, `%${escapeLike(q)}%`)))
    .orderBy(sql`${clients.name} LIKE ${`${escapeLike(q)}%`} DESC`, asc(clients.name))
    .limit(limit);
}

export async function countUnassignedProjects(userId: number): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(projects)
    .where(and(eq(projects.userId, userId), isNull(projects.clientId), isNull(projects.deletedAt)));
  return row?.n ?? 0;
}

export async function getClient(userId: number, id: number): Promise<ClientRow | null> {
  const [row] = await db
    .select({ id: clients.id, name: clients.name, description: clients.description, projectCount })
    .from(clients)
    .where(and(liveClients(userId), eq(clients.id, id)))
    .limit(1);
  return row ?? null;
}

export async function createClient(userId: number, name: string, description = ""): Promise<number> {
  const [result] = await db.insert(clients).values({ userId, name, description }).$returningId();
  if (!result) throw new Error("Insert returned no id");
  return result.id;
}

export async function updateClient(userId: number, id: number, name: string, description: string) {
  await db.update(clients).set({ name, description }).where(and(liveClients(userId), eq(clients.id, id)));
}

/** Soft-deletes the client; its projects stay, without a client (as in v1). */
export async function deleteClient(userId: number, id: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(clients).set({ deletedAt: new Date() }).where(and(liveClients(userId), eq(clients.id, id)));
    await tx
      .update(projects)
      .set({ clientId: null })
      .where(and(eq(projects.userId, userId), eq(projects.clientId, id)));
  });
}

/** Finds a client by exact name (case-insensitive) or creates it. Empty name means "no client". */
export async function findOrCreateClient(tx: Tx, userId: number, name: string): Promise<number | null> {
  const clean = name.trim();
  if (!clean) return null;
  const [existing] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(and(liveClients(userId), eq(clients.name, clean)))
    .orderBy(asc(clients.id))
    .limit(1);
  if (existing) return existing.id;
  const [created] = await tx.insert(clients).values({ userId, name: clean }).$returningId();
  return created?.id ?? null;
}

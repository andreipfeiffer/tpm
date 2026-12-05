import { and, asc, count, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "../db/client.ts";
import { clients, projects, projectStatusLog } from "../db/schema.ts";
import { ACTIVE_STATUSES, ARCHIVED_STATUSES, STATUSES, isActiveStatus, type Status } from "../lib/statuses.ts";
import { findOrCreateClient } from "./clients.ts";

/** "active" = every work-in-progress status, otherwise a single status. */
export type ProjectFilter = "active" | Status;

export type ProjectListRow = {
  id: number;
  name: string;
  status: Status;
  clientId: number | null;
  clientName: string | null;
  days: number;
  priceEstimated: number;
  priceFinal: number;
  dateEstimated: string | null;
  statusChangedAt: Date;
};

export type ProjectInput = {
  name: string;
  clientName: string;
  status: Status;
  days: number;
  priceEstimated: number;
  priceFinal: number;
  dateAdded: string;
  dateEstimated: string | null;
  description: string;
};

const live = (userId: number) => and(eq(projects.userId, userId), isNull(projects.deletedAt));

function filterWhere(userId: number, filter: ProjectFilter): SQL | undefined {
  return filter === "active"
    ? and(live(userId), inArray(projects.status, [...ACTIVE_STATUSES]))
    : and(live(userId), eq(projects.status, filter));
}

function filterOrder(filter: ProjectFilter): SQL[] {
  // Work in progress: nearest deadline first, no deadline last.
  // Archived statuses: most recent status change first.
  if (filter === "active" || isActiveStatus(filter)) {
    return [sql`${projects.dateEstimated} IS NULL`, asc(projects.dateEstimated), asc(projects.id)];
  }
  return [desc(projects.statusChangedAt), desc(projects.id)];
}

const listColumns = {
  id: projects.id,
  name: projects.name,
  status: projects.status,
  clientId: projects.clientId,
  clientName: clients.name,
  days: projects.days,
  priceEstimated: projects.priceEstimated,
  priceFinal: projects.priceFinal,
  dateEstimated: projects.dateEstimated,
  statusChangedAt: projects.statusChangedAt,
};

/** Number of projects per status, plus "active" (all work-in-progress statuses). */
export async function countByStatus(userId: number): Promise<Record<ProjectFilter, number>> {
  const rows = await db
    .select({ status: projects.status, n: count() })
    .from(projects)
    .where(live(userId))
    .groupBy(projects.status);
  const counts = Object.fromEntries([["active", 0], ...STATUSES.map((s) => [s, 0])]) as Record<ProjectFilter, number>;
  for (const row of rows) {
    counts[row.status] = row.n;
    if (isActiveStatus(row.status)) counts.active += row.n;
  }
  return counts;
}

export async function listProjects(
  userId: number,
  filter: ProjectFilter,
  limit: number,
  offset: number,
): Promise<ProjectListRow[]> {
  return db
    .select(listColumns)
    .from(projects)
    .leftJoin(clients, eq(clients.id, projects.clientId))
    .where(filterWhere(userId, filter))
    .orderBy(...filterOrder(filter))
    .limit(limit)
    .offset(offset);
}

/** clientId null = projects without a client. */
function clientWhere(userId: number, clientId: number | null) {
  return and(live(userId), clientId === null ? isNull(projects.clientId) : eq(projects.clientId, clientId));
}

export async function countClientProjects(userId: number, clientId: number | null): Promise<number> {
  const [row] = await db.select({ n: count() }).from(projects).where(clientWhere(userId, clientId));
  return row?.n ?? 0;
}

export async function listClientProjects(
  userId: number,
  clientId: number | null,
  limit: number,
  offset: number,
): Promise<ProjectListRow[]> {
  return db
    .select(listColumns)
    .from(projects)
    .leftJoin(clients, eq(clients.id, projects.clientId))
    .where(clientWhere(userId, clientId))
    .orderBy(desc(projects.dateAdded), desc(projects.id))
    .limit(limit)
    .offset(offset);
}

export async function getProject(userId: number, id: number) {
  const [row] = await db
    .select({
      ...listColumns,
      dateAdded: projects.dateAdded,
      description: projects.description,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .leftJoin(clients, eq(clients.id, projects.clientId))
    .where(and(live(userId), eq(projects.id, id)))
    .limit(1);
  return row ?? null;
}
export type ProjectDetail = NonNullable<Awaited<ReturnType<typeof getProject>>>;

/** The whole history, newest first (the longest in the v1 data has 60 changes). */
export async function listStatusHistory(projectId: number) {
  return db
    .select({ status: projectStatusLog.status, changedAt: projectStatusLog.changedAt })
    .from(projectStatusLog)
    .where(eq(projectStatusLog.projectId, projectId))
    .orderBy(desc(projectStatusLog.changedAt), desc(projectStatusLog.id));
}

/** Creates (id = null) or updates a project. A changed status is written to the history. */
export async function saveProject(userId: number, id: number | null, input: ProjectInput): Promise<number | null> {
  return db.transaction(async (tx) => {
    const clientId = await findOrCreateClient(tx, userId, input.clientName);
    const now = new Date();
    const values = {
      name: input.name,
      clientId,
      status: input.status,
      days: input.days,
      priceEstimated: input.priceEstimated,
      priceFinal: input.priceFinal,
      dateEstimated: input.dateEstimated,
      description: input.description,
      dateAdded: input.dateAdded,
    };

    if (id === null) {
      const [created] = await tx
        .insert(projects)
        .values({ ...values, userId, statusChangedAt: now })
        .$returningId();
      if (!created) throw new Error("Insert returned no id");
      await tx.insert(projectStatusLog).values({ projectId: created.id, status: input.status, changedAt: now });
      return created.id;
    }

    const [current] = await tx
      .select({ status: projects.status })
      .from(projects)
      .where(and(live(userId), eq(projects.id, id)))
      .for("update");
    if (!current) return null;
    const statusChanged = current.status !== input.status;
    await tx
      .update(projects)
      .set(statusChanged ? { ...values, statusChangedAt: now } : values)
      .where(and(live(userId), eq(projects.id, id)));
    if (statusChanged) {
      await tx.insert(projectStatusLog).values({ projectId: id, status: input.status, changedAt: now });
    }
    return id;
  });
}

/** Changes only the status (from the list). Returns false when the project doesn't exist. */
export async function setProjectStatus(userId: number, id: number, status: Status): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: projects.status })
      .from(projects)
      .where(and(live(userId), eq(projects.id, id)))
      .for("update");
    if (!current) return false;
    if (current.status === status) return true;
    const now = new Date();
    await tx.update(projects).set({ status, statusChangedAt: now }).where(eq(projects.id, id));
    await tx.insert(projectStatusLog).values({ projectId: id, status, changedAt: now });
    return true;
  });
}

export async function deleteProject(userId: number, id: number): Promise<boolean> {
  const [result] = await db
    .update(projects)
    .set({ deletedAt: new Date() })
    .where(and(live(userId), eq(projects.id, id)));
  return result.affectedRows > 0;
}

export { ACTIVE_STATUSES, ARCHIVED_STATUSES };

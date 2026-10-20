import { and, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { commitments, overheadSchedules, payments, projects, studios } from "@/db/schema";
import { normalizeOverheadSchedule, type OverheadDashboardData, type OverheadSchedule } from "../overhead";
import { advertisingExpenseProjectFilter } from "../query-helpers";

/** Owner-only callers. Recurrences also supply the rolling cash planning window. */
export async function getOverheadDashboardData(db: Db = getDb()): Promise<OverheadDashboardData> {
  const managementOverhead = and(eq(projects.isOverhead, true), isNull(projects.archivedAt), sql`not (${advertisingExpenseProjectFilter()})`);
  const projectRows = await db.select({ id: projects.id, name: projects.name, studioName: studios.name, studioId: studios.id }).from(projects).innerJoin(studios, eq(studios.id, projects.owningStudioId)).where(managementOverhead).orderBy(studios.name);
  const [schedules, commitmentRows, paymentRows] = await Promise.all([
    db.select({ schedule: {...getTableColumns(overheadSchedules),version:sql<string>`${overheadSchedules.updatedAt}::text`} }).from(overheadSchedules).innerJoin(projects, eq(projects.id, overheadSchedules.projectId)).where(managementOverhead).orderBy(overheadSchedules.name),
    db.select({ id: commitments.id, projectId: projects.id, projectName: projects.name, studioName: studios.name, label: commitments.personLabel, notes:commitments.notes, amount: commitments.amount, currency: commitments.currency, status: commitments.status, dueDate: commitments.dueDate,
      paid: sql<string>`coalesce((select sum(p.amount) from payments p where p.commitment_id=${commitments.id} and p.status='Recorded'),0)::text`,
      pending: sql<string>`coalesce((select sum(p.amount) from payments p where p.commitment_id=${commitments.id} and p.status='Pending'),0)::text`,
    }).from(commitments).innerJoin(projects, eq(projects.id, commitments.projectId)).innerJoin(studios, eq(studios.id, projects.owningStudioId)).where(managementOverhead).orderBy(commitments.personLabel),
    db.select({ id: payments.id, commitmentId: payments.commitmentId, projectId: projects.id, projectName: projects.name, studioName: studios.name, label: commitments.personLabel, amount: payments.amount, currency: commitments.currency, method: payments.method, paidOn: sql<string>`(${payments.paidAt} AT TIME ZONE 'America/Indianapolis')::date::text` }).from(payments).innerJoin(commitments, eq(commitments.id, payments.commitmentId)).innerJoin(projects, eq(projects.id, commitments.projectId)).innerJoin(studios, eq(studios.id, projects.owningStudioId)).where(and(managementOverhead, eq(payments.status, "Recorded"))).orderBy(payments.paidAt),
  ]);
  return { today: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Indianapolis", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()), projects: projectRows, commitments: commitmentRows, payments: paymentRows,
    schedules: schedules.map(({ schedule: row }) => ({ ...row, currency: row.currency as OverheadSchedule["currency"], cadence: row.cadence as OverheadSchedule["cadence"], updatedAt: row.version })) };
}

export async function saveOverheadSchedule(input: Omit<OverheadSchedule, "updatedAt" | "updatedBy"> & { expectedUpdatedAt: string | null; actorLabel: string }, db: Db = getDb()) {
  const row = normalizeOverheadSchedule(input);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(row.id) || !uuid.test(row.projectId) || (row.commitmentId && !uuid.test(row.commitmentId))) throw new Error("Invalid schedule or linked record ID.");
  const [project] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, row.projectId), eq(projects.isOverhead, true), isNull(projects.archivedAt), sql`not (${advertisingExpenseProjectFilter()})`));
  if (!project) throw new Error("Choose an active Overhead project.");
  if (row.commitmentId) {
    const [linked] = await db.select({ projectId: commitments.projectId, currency: commitments.currency }).from(commitments).where(eq(commitments.id, row.commitmentId));
    if (!linked || linked.projectId !== row.projectId || linked.currency.trim().toUpperCase() !== row.currency) throw new Error("Linked commitment must belong to this Overhead project and currency.");
  }
  if (!input.actorLabel.trim()) throw new Error("An owner actor is required.");
  const values = { projectId: row.projectId, commitmentId: row.commitmentId, name: row.name, amount: row.amount, currency: row.currency, cadence: row.cadence, startsOn: row.startsOn, endsOn: row.endsOn, active: row.active, sourceEvidence: row.sourceEvidence, notes: row.notes, updatedBy: input.actorLabel.trim() };
  let saved;
  try {
    if (input.expectedUpdatedAt == null) saved = await db.insert(overheadSchedules).values({ id: row.id, ...values }).onConflictDoNothing().returning({ updatedAt: overheadSchedules.updatedAt });
    else {
      if (!Number.isFinite(Date.parse(input.expectedUpdatedAt))) throw new Error("Invalid schedule version.");
      saved = await db.update(overheadSchedules).set({ ...values, updatedAt: sql`greatest(date_trunc('milliseconds',clock_timestamp()),${overheadSchedules.updatedAt}+interval '1 millisecond')` }).where(and(eq(overheadSchedules.id, row.id), sql`${overheadSchedules.updatedAt}=${input.expectedUpdatedAt}::timestamptz`)).returning({ updatedAt: overheadSchedules.updatedAt });
    }
  } catch (error) {
    if (String(error).includes("unique") || String(error).includes("duplicate")) throw new Error("An active schedule already uses this name or linked commitment. Edit the existing plan.");
    throw error;
  }
  if (saved.length !== 1) throw new Error("Schedule changed or already exists. Refresh and edit the existing plan.");
  return { updatedAt: saved[0].updatedAt.toISOString() };
}

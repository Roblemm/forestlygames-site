import { getDb } from "@/db";
import { projectActivityLog } from "@/db/schema";
import { recordAdminActivity } from "@/lib/ops/admin-activity";
import { desc, eq } from "drizzle-orm";

export { summarizeProjectChanges } from "@/lib/ops/activity-display";

export type ProjectActivityInput = {
  projectId: string;
  projectName?: string | null;
  eventType: string;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  actorLabel?: string | null;
  actorUserId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
};

export async function recordProjectActivity(input: ProjectActivityInput): Promise<void> {
  const db = getDb();
  const actorLabel = input.actorLabel ?? "Admin";

  await db.insert(projectActivityLog).values({
    projectId: input.projectId,
    eventType: input.eventType,
    summary: input.summary,
    actorLabel: input.actorLabel ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    metadata: input.metadata ?? null,
  });

  await recordAdminActivity({
    projectId: input.projectId,
    projectName: input.projectName ?? null,
    actorLabel,
    actorUserId: input.actorUserId ?? null,
    eventType: input.eventType,
    summary: input.summary,
    targetType: input.targetType ?? "project",
    targetId: input.targetId ?? input.projectId,
    before: input.before ?? null,
    after: input.after ?? null,
    metadata: input.metadata ?? null,
  });
}

export async function getProjectActivityLog(projectId: string, limit = 100) {
  const db = getDb();
  return db
    .select()
    .from(projectActivityLog)
    .where(eq(projectActivityLog.projectId, projectId))
    .orderBy(desc(projectActivityLog.createdAt))
    .limit(limit);
}

const TRACKED_PROJECT_FIELDS = [
  "name",
  "status",
  "startDate",
  "originalDeadline",
  "targetDeadline",
  "actualReleaseDate",
  "projectLead",
  "priority",
  "notes",
  "internalNotes",
  "lastUpdate",
  "projectBudgetAmount",
  "fundingSourceId",
  "owningStudioId",
] as const;

export function projectSnapshotForActivity(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of TRACKED_PROJECT_FIELDS) {
    if (key in row) out[key] = row[key] ?? null;
  }
  return out;
}

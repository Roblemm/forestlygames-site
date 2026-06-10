import { and, desc, eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { adminActivityLog } from "@/db/schema";

export type AdminActivityInput = {
  projectId?: string | null;
  projectName?: string | null;
  actorLabel: string;
  actorUserId?: string | null;
  eventType: string;
  summary: string;
  targetType?: string | null;
  targetId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
};

export async function recordAdminActivity(input: AdminActivityInput): Promise<void> {
  const db = getDb();
  await db.insert(adminActivityLog).values({
    projectId: input.projectId ?? null,
    projectName: input.projectName?.trim() || null,
    actorLabel: input.actorLabel,
    actorUserId: input.actorUserId ?? null,
    eventType: input.eventType,
    summary: input.summary,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    metadata: input.metadata ?? null,
  });
}

export type AdminActivityLogRow = typeof adminActivityLog.$inferSelect;

export async function getAdminActivityLog(opts?: {
  limit?: number;
  actorUserId?: string | null;
  actorLabel?: string | null;
}) {
  const db = getDb();
  const limit = opts?.limit ?? 250;
  const conditions = [];

  if (opts?.actorUserId?.trim()) {
    conditions.push(eq(adminActivityLog.actorUserId, opts.actorUserId.trim()));
  } else if (opts?.actorLabel?.trim()) {
    conditions.push(eq(adminActivityLog.actorLabel, opts.actorLabel.trim()));
  }

  return db
    .select()
    .from(adminActivityLog)
    .where(conditions.length > 0 ? and(...conditions) : sql`true`)
    .orderBy(desc(adminActivityLog.createdAt))
    .limit(limit);
}

export async function getAdminActivityActors() {
  const db = getDb();
  const rows = await db
    .select({
      actorUserId: adminActivityLog.actorUserId,
      actorLabel: adminActivityLog.actorLabel,
      count: sql<number>`count(*)::int`,
    })
    .from(adminActivityLog)
    .groupBy(adminActivityLog.actorUserId, adminActivityLog.actorLabel)
    .orderBy(desc(sql`count(*)`), adminActivityLog.actorLabel);

  return rows.map((r) => ({
    actorUserId: r.actorUserId,
    actorLabel: r.actorLabel,
    count: Number(r.count) || 0,
  }));
}

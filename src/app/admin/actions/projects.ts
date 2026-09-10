"use server";

import { PROJECT_STATUSES } from "@/lib/ops/project-status";

import { activityActor, isOverheadProjectName, parseMoney, parseProjectOpsFromForm, requireAuth, revalidateProjectPaths } from "@/lib/admin/action-utils";
import { assertProjectAccess } from "@/lib/admin/permissions";
import { getDb } from "@/db";
import { commitments, payments, projects, studios } from "@/db/schema";
import { projectSnapshotForActivity, recordProjectActivity, summarizeProjectChanges } from "@/lib/ops/project-activity";
import { eq, inArray, sql } from "drizzle-orm";

export async function createProjectAction(formData: FormData) {
  const session = await requireAuth();
  if (session.role !== "owner") throw new Error("Only owners can create projects.");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Name required");
  const owningStudioId = String(formData.get("owningStudioId") ?? "");
  const fundingSourceIdRaw = String(formData.get("fundingSourceId") ?? "").trim();
  const status = String(formData.get("status") ?? "Active").trim() || "Active";
  if (!(PROJECT_STATUSES as readonly string[]).includes(status)) throw new Error("Unsupported project status");
  const budgetRaw = String(formData.get("projectBudgetAmount") ?? "").trim();
  const robuxRaw = String(formData.get("robuxBudgetAlloc") ?? "").trim();
  const ops = parseProjectOpsFromForm(formData);
  const isOverhead = isOverheadProjectName(name);

  const db = getDb();
  const [created] = await db
    .insert(projects)
    .values({
      name,
      owningStudioId,
      fundingSourceId: fundingSourceIdRaw.length > 0 ? fundingSourceIdRaw : null,
      status,
      projectBudgetAmount: budgetRaw.length > 0 ? parseMoney(budgetRaw) : null,
      robuxBudgetAlloc: robuxRaw.length > 0 ? parseMoney(robuxRaw) : null,
      ...(isOverhead ? { isOverhead: true, countsAgainstStudioCap: false } : {}),
      ...ops,
      originalDeadline: String(formData.get("originalDeadline") ?? "").trim() || ops.targetDeadline,
    })
    .returning();

  if (created) {
    const actor = activityActor(session);
    await recordProjectActivity({
      projectId: created.id,
      projectName: name,
      eventType: "project_created",
      summary: `Created project "${name}"`,
      after: projectSnapshotForActivity(created as unknown as Record<string, unknown>),
      actorLabel: actor.actorLabel,
      actorUserId: actor.actorUserId,
    });
  }

  revalidateProjectPaths(created?.id);
}

export async function updateProjectAction(projectId: string, formData: FormData) {
  const session = await requireAuth();
  if (session.role !== "owner") throw new Error("Only owners can edit project settings.");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Name required");
  const owningStudioId = String(formData.get("owningStudioId") ?? "").trim();
  if (!owningStudioId) throw new Error("Studio required");
  const fundingSourceIdRaw = String(formData.get("fundingSourceId") ?? "").trim();
  const status = String(formData.get("status") ?? "Active").trim() || "Active";
  if (!(PROJECT_STATUSES as readonly string[]).includes(status)) throw new Error("Unsupported project status");
  const budgetRaw = String(formData.get("projectBudgetAmount") ?? "").trim();
  const robuxRaw = String(formData.get("robuxBudgetAlloc") ?? "").trim();
  const ops = parseProjectOpsFromForm(formData);
  const isOverhead = isOverheadProjectName(name);

  const db = getDb();
  const [before] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!before) throw new Error("Project not found");

  const [studioRow] = await db.select().from(studios).where(eq(studios.id, owningStudioId)).limit(1);
  if (!studioRow) throw new Error("Studio not found");

  const [updated] = await db
    .update(projects)
    .set({
      name,
      owningStudioId,
      fundingSourceId: fundingSourceIdRaw.length > 0 ? fundingSourceIdRaw : null,
      status,
      projectBudgetAmount: budgetRaw.length > 0 ? parseMoney(budgetRaw) : null,
      robuxBudgetAlloc: robuxRaw.length > 0 ? parseMoney(robuxRaw) : null,
      ...(isOverhead ? { isOverhead: true, countsAgainstStudioCap: false } : {}),
      ...ops,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId))
    .returning();

  if (updated) {
    const actor = activityActor(session);
    const beforeSnap = projectSnapshotForActivity(before as unknown as Record<string, unknown>);
    const afterSnap = projectSnapshotForActivity(updated as unknown as Record<string, unknown>);

    let beforeStudioName: string | null = null;
    let afterStudioName: string | null = null;
    if (before.owningStudioId !== owningStudioId) {
      const studioIds = [before.owningStudioId, owningStudioId];
      const studioRows = await db
        .select({ id: studios.id, name: studios.name })
        .from(studios)
        .where(inArray(studios.id, studioIds));
      beforeStudioName = studioRows.find((s) => s.id === before.owningStudioId)?.name ?? null;
      afterStudioName = studioRows.find((s) => s.id === owningStudioId)?.name ?? studioRow.name;
    }

    const changeOpts = { beforeStudioName, afterStudioName };
    await recordProjectActivity({
      projectId,
      projectName: updated.name,
      eventType: "project_updated",
      summary: summarizeProjectChanges(beforeSnap, afterSnap, updated.name, changeOpts),
      before: beforeSnap,
      after: afterSnap,
      metadata: changeOpts,
      actorLabel: actor.actorLabel,
      actorUserId: actor.actorUserId,
    });
  }

  revalidateProjectPaths(projectId);
}

export async function updateProjectNotesAction(projectId: string, formData: FormData) {
  const session = await requireAuth();
  await assertProjectAccess(projectId);
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const db = getDb();
  const [before] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!before) throw new Error("Project not found");

  const [updated] = await db
    .update(projects)
    .set({ notes, updatedAt: new Date() })
    .where(eq(projects.id, projectId))
    .returning();

  if (updated) {
    const actor = activityActor(session);
    const beforeSnap = projectSnapshotForActivity(before as unknown as Record<string, unknown>);
    const afterSnap = projectSnapshotForActivity(updated as unknown as Record<string, unknown>);
    await recordProjectActivity({
      projectId,
      projectName: updated.name,
      eventType: "note_updated",
      summary: "Updated project notes",
      before: beforeSnap,
      after: afterSnap,
      actorLabel: actor.actorLabel,
      actorUserId: actor.actorUserId,
    });
  }

  revalidateProjectPaths(projectId);
}

export async function archiveProjectAction(projectId: string) {
  const session = await requireAuth();
  if (session.role !== "owner") throw new Error("Only owners can archive projects.");
  const db = getDb();
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!row) throw new Error("Project not found");
  if (row.archivedAt) return;

  await db
    .update(projects)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(eq(projects.id, projectId));

  const actor = activityActor(session);
  await recordProjectActivity({
    projectId,
    projectName: row.name,
    eventType: "archived",
    summary: `Archived project "${row.name}"`,
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  revalidateProjectPaths(projectId);
}

export async function unarchiveProjectAction(projectId: string) {
  const session = await requireAuth();
  if (session.role !== "owner") throw new Error("Only owners can unarchive projects.");
  const db = getDb();
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!row) throw new Error("Project not found");
  if (!row.archivedAt) return;

  await db
    .update(projects)
    .set({ archivedAt: null, updatedAt: new Date() })
    .where(eq(projects.id, projectId));

  const actor = activityActor(session);
  await recordProjectActivity({
    projectId,
    projectName: row.name,
    eventType: "unarchived",
    summary: `Restored project "${row.name}" from archive`,
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  revalidateProjectPaths(projectId);
}

export async function deleteProjectAction(projectId: string) {
  const session = await requireAuth();
  if (session.role !== "owner") throw new Error("Only owners can delete projects.");
  const db = getDb();
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!row) throw new Error("Project not found");

  const [{ commitmentCount }] = await db
    .select({ commitmentCount: sql<number>`count(*)::int` })
    .from(commitments)
    .where(eq(commitments.projectId, projectId));

  const [{ paymentCount }] = await db
    .select({ paymentCount: sql<number>`count(*)::int` })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .where(eq(commitments.projectId, projectId));

  const commitmentsN = Number(commitmentCount) || 0;
  const paymentsN = Number(paymentCount) || 0;

  if (paymentsN > 0) {
    throw new Error(
      "Cannot delete a project with payment history. Archive it instead to hide from dashboards while preserving records.",
    );
  }
  if (commitmentsN > 0) {
    throw new Error(
      "Cannot delete a project with commitments. Archive it instead, or remove all commitments first.",
    );
  }

  const actor = activityActor(session);
  await recordProjectActivity({
    projectId,
    projectName: row.name,
    eventType: "deleted",
    summary: `Deleted project "${row.name}"`,
    before: projectSnapshotForActivity(row as unknown as Record<string, unknown>),
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  await db.delete(projects).where(eq(projects.id, projectId));
  revalidateProjectPaths();
}

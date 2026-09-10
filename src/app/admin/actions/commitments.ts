"use server";

import { revalidatePath } from "next/cache";

import { activityActor, parseMoney, requireAuth, revalidateProjectPaths } from "@/lib/admin/action-utils";
import { assertProjectAccess } from "@/lib/admin/permissions";
import { getDb } from "@/db";
import { commitments, payments, projects } from "@/db/schema";
import { parseCommitmentStatus } from "@/lib/budget/commitment-status";
import { nextCommitmentPublicCode } from "@/lib/budget/queries/commitments-admin";
import { toNumber } from "@/lib/budget/numbers";
import { syncCommitmentPaidStatusFromLedger } from "@/lib/budget/payment-ledger";
import {
  commitmentSnapshotForActivity,
  describeCommitmentCreated,
  summarizeCommitmentChanges,
} from "@/lib/ops/activity-display";
import { recordProjectActivity } from "@/lib/ops/project-activity";
import { and, eq, inArray, sql } from "drizzle-orm";

function checkboxValue(formData: FormData, name: string, defaultValue: boolean): boolean {
  const values = formData.getAll(name).map((value) => String(value));
  if (values.includes("on")) return true;
  if (values.includes("off")) return false;
  return defaultValue;
}

function assertCommitmentUnlockedForEditor(
  session: Awaited<ReturnType<typeof requireAuth>>,
  row: { isLocked: boolean },
) {
  if (row.isLocked && session.role !== "owner") {
    throw new Error("This commitment is locked. Only owners can edit it.");
  }
}

export async function createCommitmentAction(projectId: string, formData: FormData) {
  const session = await requireAuth();
  await assertProjectAccess(projectId);
  const personLabel = String(formData.get("personLabel") ?? "").trim();
  if (!personLabel) throw new Error("Person / slot required");
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const dueRaw = String(formData.get("dueDate") ?? "").trim();
  const rawStatus = String(formData.get("status") ?? "APPROVED");
  if (!["APPROVED", "PLANNED", "PAID", "CANCELLED"].includes(rawStatus)) throw new Error("Choose a valid agreement status.");
  const status = parseCommitmentStatus(rawStatus);
  const needsReview = checkboxValue(formData, "agreementNeedsReview", true);
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const publicCodeManual = String(formData.get("publicCode") ?? "").trim();
  const currency = String(formData.get("currency") ?? "USD").trim() || "USD";
  const isLocked = session.role === "owner" ? checkboxValue(formData, "isLocked", false) : false;

  const db = getDb();
  const code =
    publicCodeManual.length > 0 ? publicCodeManual : await nextCommitmentPublicCode();

  if (status === "PAID") {
    throw new Error("New commitments cannot start as PAID. Choose APPROVED or PLANNED, then record a payment from the project or Payments page.");
  }

  await db.insert(commitments).values({
    projectId,
    personLabel,
    amount,
    currency,
    dueDate: dueRaw.length > 0 ? dueRaw : null,
    status,
    publicCode: code,
    agreementNeedsReview: needsReview,
    isLocked,
    notes,
  });

  const [proj] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, projectId)).limit(1);
  const afterSnap = commitmentSnapshotForActivity({
    personLabel,
    amount,
    currency,
    dueDate: dueRaw.length > 0 ? dueRaw : null,
    status,
    agreementNeedsReview: needsReview,
    notes,
    projectId,
  });
  const actor = activityActor(session);
  await recordProjectActivity({
    projectId,
    projectName: proj?.name,
    eventType: "commitment_added",
    summary: describeCommitmentCreated(afterSnap),
    after: afterSnap,
    targetType: "commitment",
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  revalidateProjectPaths(projectId);
  revalidatePath("/admin/commitments");
}

export async function updateCommitmentAction(commitmentId: string, projectId: string, formData: FormData) {
  const session = await requireAuth();
  await assertProjectAccess(projectId);
  const targetProjectId = String(formData.get("projectId") ?? projectId).trim();
  if (!targetProjectId) throw new Error("Project required");
  await assertProjectAccess(targetProjectId);
  const personLabel = String(formData.get("personLabel") ?? "").trim();
  if (!personLabel) throw new Error("Person / slot required");
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const currency = String(formData.get("currency") ?? "USD").trim() || "USD";
  const dueRaw = String(formData.get("dueDate") ?? "").trim();
  const rawStatus = String(formData.get("status") ?? "APPROVED");
  if (!["APPROVED", "PLANNED", "PAID", "CANCELLED"].includes(rawStatus)) throw new Error("Choose a valid agreement status.");
  const status = parseCommitmentStatus(rawStatus);
  const needsReview = checkboxValue(formData, "agreementNeedsReview", false);
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const db = getDb();
  const [beforeRow] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!beforeRow) throw new Error("Commitment not found");
  await assertProjectAccess(beforeRow.projectId);
  assertCommitmentUnlockedForEditor(session, beforeRow);

  if (currency !== beforeRow.currency) {
    const [history] = await db.select({ id: payments.id }).from(payments).where(eq(payments.commitmentId, commitmentId)).limit(1);
    if (history) throw new Error('Cannot change currency after payments have been recorded.');
  }
  if (status === "PAID") {
    const [{ total }] = await db
      .select({
        total: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .where(and(eq(payments.commitmentId, commitmentId), eq(payments.status, "Recorded")));
    const paid = toNumber(total);
    if (paid + 0.005 < toNumber(amount)) {
      throw new Error(
        "Payments must cover the full line before marking PAID. Record payouts with Pay, or lower the commitment amount if the obligation was reduced.",
      );
    }
  }

  await db
    .update(commitments)
    .set({
      projectId: targetProjectId,
      personLabel,
      amount,
      currency,
      dueDate: dueRaw.length > 0 ? dueRaw : null,
      status,
      agreementNeedsReview: needsReview,
      isLocked:
        session.role === "owner"
          ? checkboxValue(formData, "isLocked", beforeRow.isLocked)
          : beforeRow.isLocked,
      notes,
      updatedAt: new Date(),
    })
    .where(eq(commitments.id, commitmentId));
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);

  const beforeSnap = commitmentSnapshotForActivity(beforeRow as unknown as Record<string, unknown>);
  const afterSnap = commitmentSnapshotForActivity({
    personLabel,
    amount,
    currency,
    dueDate: dueRaw.length > 0 ? dueRaw : null,
    status,
    agreementNeedsReview: needsReview,
    notes,
    projectId: targetProjectId,
  });

  let beforeProjectName: string | null = null;
  let afterProjectName: string | null = null;
  if (beforeSnap.projectId !== afterSnap.projectId) {
    const projectIds = [String(beforeSnap.projectId), String(afterSnap.projectId)];
    const projectRows = await db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(inArray(projects.id, projectIds));
    beforeProjectName = projectRows.find((p) => p.id === beforeSnap.projectId)?.name ?? null;
    afterProjectName = projectRows.find((p) => p.id === afterSnap.projectId)?.name ?? null;
  }

  const [proj] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, targetProjectId)).limit(1);
  const actor = activityActor(session);
  await recordProjectActivity({
    projectId: targetProjectId,
    projectName: proj?.name,
    eventType: "commitment_updated",
    summary: summarizeCommitmentChanges(beforeSnap, afterSnap, { beforeProjectName, afterProjectName }),
    before: beforeSnap,
    after: afterSnap,
    metadata: { commitmentId, beforeProjectName, afterProjectName },
    targetType: "commitment",
    targetId: commitmentId,
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  revalidateProjectPaths(projectId);
  revalidateProjectPaths(targetProjectId);
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
}

export async function deleteCommitmentAction(commitmentId: string) {
  const session = await requireAuth();
  const db = getDb();
  const [beforeRow] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!beforeRow) throw new Error("Commitment not found");
  await assertProjectAccess(beforeRow.projectId);
  await assertProjectAccess(beforeRow.projectId);
  assertCommitmentUnlockedForEditor(session, beforeRow);

  const [{ paymentCount }] = await db
    .select({ paymentCount: sql<number>`count(*)::int` })
    .from(payments)
    .where(eq(payments.commitmentId, commitmentId));

  if ((Number(paymentCount) || 0) > 0) {
    throw new Error("Cannot delete a commitment with payment history. Delete its payments first, or cancel the commitment instead.");
  }

  await db.delete(commitments).where(eq(commitments.id, commitmentId));

  const [proj] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, beforeRow.projectId)).limit(1);
  const actor = activityActor(session);
  await recordProjectActivity({
    projectId: beforeRow.projectId,
    projectName: proj?.name,
    eventType: "commitment_deleted",
    summary: `Deleted commitment for ${beforeRow.personLabel}.`,
    before: commitmentSnapshotForActivity(beforeRow as unknown as Record<string, unknown>),
    targetType: "commitment",
    targetId: commitmentId,
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  revalidateProjectPaths(beforeRow.projectId);
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
}

export async function updateCommitmentStatusAction(
  commitmentId: string,
  projectId: string,
  formData: FormData,
) {
  const session = await requireAuth();
  await assertProjectAccess(projectId);
  const rawStatus = String(formData.get("status") ?? "APPROVED");
  if (!["APPROVED", "PLANNED", "PAID", "CANCELLED"].includes(rawStatus)) throw new Error("Choose a valid agreement status.");
  const status = parseCommitmentStatus(rawStatus);
  if (status === "PAID") {
    throw new Error("Use Pay to record a payment. The line becomes PAID when payments cover the amount.");
  }
  const db = getDb();
  const [beforeRow] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!beforeRow) throw new Error("Commitment not found");
  await assertProjectAccess(beforeRow.projectId);
  assertCommitmentUnlockedForEditor(session, beforeRow);

  const beforeStatus = parseCommitmentStatus(beforeRow.status);
  if (beforeStatus === status) {
    revalidateProjectPaths(projectId);
    revalidatePath("/admin");
    revalidatePath("/admin/commitments");
    revalidatePath("/admin/payments");
    return;
  }

  await db
    .update(commitments)
    .set({ status, updatedAt: new Date() })
    .where(eq(commitments.id, commitmentId));
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);

  const beforeSnap = commitmentSnapshotForActivity(beforeRow as unknown as Record<string, unknown>);
  const afterSnap = { ...beforeSnap, status };
  const [proj] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, projectId)).limit(1);
  const actor = activityActor(session);
  await recordProjectActivity({
    projectId,
    projectName: proj?.name,
    eventType: "commitment_status_changed",
    summary: summarizeCommitmentChanges(beforeSnap, afterSnap),
    before: beforeSnap,
    after: afterSnap,
    metadata: { commitmentId },
    targetType: "commitment",
    targetId: commitmentId,
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  revalidateProjectPaths(projectId);
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
}

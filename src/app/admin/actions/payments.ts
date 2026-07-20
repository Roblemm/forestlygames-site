"use server";

import { revalidatePath } from "next/cache";

import { activityActor, parseMoney, requireAuth, revalidateProjectPaths } from "@/lib/admin/action-utils";
import { assertProjectAccess } from "@/lib/admin/permissions";
import { getDb } from "@/db";
import { commitments, payments, projects } from "@/db/schema";
import { toNumber } from "@/lib/budget/numbers";
import { syncCommitmentPaidStatusFromLedger } from "@/lib/budget/payment-ledger";
import { replacePendingPayment } from "@/lib/budget/pending-payments";
import { paymentSnapshotForActivity, summarizePaymentChanges } from "@/lib/ops/activity-display";
import { recordProjectActivity } from "@/lib/ops/project-activity";
import { formatUsd } from "@/lib/format-money";
import { parsePaymentStatus } from "@/lib/budget/payment-status";
import { and, eq, ne } from "drizzle-orm";

export async function createPaymentAction(commitmentId: string, projectId: string, formData: FormData) {
  const session = await requireAuth();
  await assertProjectAccess(projectId);
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const paidAtRaw = String(formData.get("paidAt") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim() || null;
  const reference = String(formData.get("reference") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const status = parsePaymentStatus(String(formData.get("status") ?? "Recorded"));

  const db = getDb();
  const [commitmentRow] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!commitmentRow) throw new Error("Commitment not found");
  if (commitmentRow.status === "CANCELLED") {
    throw new Error("Cannot record payments on a cancelled commitment.");
  }

  const paidAt = paidAtRaw.length > 0 ? new Date(paidAtRaw) : new Date();
  if (status === "Pending") {
    await replacePendingPayment(db, { commitmentId, amount, paidAt, method, reference, notes });
  } else {
    await db
      .delete(payments)
      .where(and(eq(payments.commitmentId, commitmentId), eq(payments.status, "Pending")));
    await db.insert(payments).values({
      commitmentId,
      amount,
      paidAt,
      method,
      reference,
      notes,
      status,
    });
  }
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);

  const afterSnap = paymentSnapshotForActivity({
    amount,
    paidAt: paidAt.toISOString(),
    method,
    reference,
    notes,
    status,
    personLabel: commitmentRow.personLabel,
  });

  const [proj] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, projectId)).limit(1);
  const actor = activityActor(session);
  await recordProjectActivity({
    projectId,
    projectName: proj?.name,
    eventType: "payment_recorded",
    summary: `Recorded payment of ${formatUsd(toNumber(amount))} for ${commitmentRow.personLabel}`,
    after: afterSnap,
    metadata: { commitmentId, personLabel: commitmentRow.personLabel },
    targetType: "payment",
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
  });

  revalidateProjectPaths(projectId);
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
}

export async function updatePaymentAction(paymentId: string, formData: FormData) {
  const session = await requireAuth();
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const paidAtRaw = String(formData.get("paidAt") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim() || null;
  const reference = String(formData.get("reference") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const status = parsePaymentStatus(String(formData.get("status") ?? "Recorded"));

  const db = getDb();
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!row) throw new Error("Payment not found");

  const beforeSnap = paymentSnapshotForActivity(row as unknown as Record<string, unknown>);
  const nextPaidAt = paidAtRaw.length > 0 ? new Date(paidAtRaw) : row.paidAt;

  await db
    .delete(payments)
    .where(
      and(
        eq(payments.commitmentId, row.commitmentId),
        eq(payments.status, "Pending"),
        ne(payments.id, paymentId),
      ),
    );
  await db
    .update(payments)
    .set({
      amount,
      paidAt: nextPaidAt,
      method,
      reference,
      notes,
      status,
    })
    .where(eq(payments.id, paymentId));

  const [c] = await db.select().from(commitments).where(eq(commitments.id, row.commitmentId)).limit(1);
  if (c?.projectId) {
    await assertProjectAccess(c.projectId);
  }
  await syncCommitmentPaidStatusFromLedger(db, row.commitmentId);

  if (c?.projectId) {
    const afterSnap = paymentSnapshotForActivity({
      amount,
      paidAt: nextPaidAt instanceof Date ? nextPaidAt.toISOString() : String(nextPaidAt),
      method,
      reference,
      notes,
      status,
    });
    const [proj] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, c.projectId)).limit(1);
    const actor = activityActor(session);
    await recordProjectActivity({
      projectId: c.projectId,
      projectName: proj?.name,
      eventType: "payment_updated",
      summary: summarizePaymentChanges(beforeSnap, afterSnap, c.personLabel),
      before: beforeSnap,
      after: afterSnap,
      metadata: { paymentId, commitmentId: row.commitmentId, personLabel: c.personLabel },
      targetType: "payment",
      targetId: paymentId,
      actorLabel: actor.actorLabel,
      actorUserId: actor.actorUserId,
    });
  }

  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  if (c?.projectId) {
    revalidateProjectPaths(c.projectId);
  }
}

export async function deletePaymentAction(paymentId: string) {
  const session = await requireAuth();
  const db = getDb();
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!row) throw new Error("Payment not found");
  const commitmentId = row.commitmentId;
  const [c] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (c?.projectId) {
    await assertProjectAccess(c.projectId);
  }

  await db.delete(payments).where(eq(payments.id, paymentId));
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);

  if (c?.projectId) {
    const beforeSnap = paymentSnapshotForActivity({
      ...row,
      personLabel: c.personLabel,
    } as unknown as Record<string, unknown>);
    const [proj] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, c.projectId)).limit(1);
    const actor = activityActor(session);
    await recordProjectActivity({
      projectId: c.projectId,
      projectName: proj?.name,
      eventType: "payment_deleted",
      summary: `Removed payment of ${formatUsd(toNumber(row.amount))} for ${c.personLabel}`,
      before: beforeSnap,
      metadata: { paymentId, commitmentId, personLabel: c.personLabel },
      targetType: "payment",
      targetId: paymentId,
      actorLabel: actor.actorLabel,
      actorUserId: actor.actorUserId,
    });
  }

  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  if (c?.projectId) {
    revalidateProjectPaths(c.projectId);
  }
}

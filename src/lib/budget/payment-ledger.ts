import { and, eq, sql } from "drizzle-orm";

import type { Db } from "@/db";
import { commitments, payments } from "@/db/schema";

import { toNumber } from "./queries";

/**
 * After inserting/updating/deleting payments: if totals cover the commitment, mark PAID;
 * if totals drop below and status was PAID, reopen as APPROVED. Never touches CANCELLED.
 */
export async function syncCommitmentPaidStatusFromLedger(db: Db, commitmentId: string) {
  const [c] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!c) return;
  if (c.status === "CANCELLED") return;

  const [{ total }] = await db
    .select({
      total: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
    })
    .from(payments)
    .where(and(eq(payments.commitmentId, commitmentId), eq(payments.status, "Recorded")));

  const paid = toNumber(total);
  const owed = toNumber(c.amount);
  const tol = 0.005;

  if (paid + tol >= owed) {
    await db
      .update(commitments)
      .set({ status: "PAID", updatedAt: new Date() })
      .where(eq(commitments.id, commitmentId));
    return;
  }

  if (c.status === "PAID" && paid + tol < owed) {
    await db
      .update(commitments)
      .set({ status: "APPROVED", updatedAt: new Date() })
      .where(eq(commitments.id, commitmentId));
  }
}

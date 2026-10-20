import {needsAgreementReview} from "../agreement-review";
import { and, eq, inArray, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments, projects, studios } from "@/db/schema";
import { toNumber } from "@/lib/budget/numbers";

export async function getCommitmentsAdminList(projectId?: string | null) {
  const db = getDb();
  const rows = await db
    .select({
      id: commitments.id,
      personLabel: commitments.personLabel,
      amount: commitments.amount,
      currency: commitments.currency,
      status: commitments.status,
      dueDate: commitments.dueDate,
      agreementNeedsReview: commitments.agreementNeedsReview,
      isLocked: commitments.isLocked,
      notes: commitments.notes,
      projectId: projects.id,
      projectName: projects.name,
      studioSlug: studios.slug,
      studioName: studios.name,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(projectId ? eq(commitments.projectId, projectId) : sql`true`)
    .orderBy(projects.name, commitments.dueDate, commitments.createdAt);

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const agg = await db
    .select({
      commitmentId: payments.commitmentId,
      paymentCount: sql<number>`count(*)::int`,
      totalPaid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      lastPaidAt: sql<Date | null>`max(${payments.paidAt})`,
    })
    .from(payments)
    .where(and(inArray(payments.commitmentId, ids), eq(payments.status, "Recorded")))
    .groupBy(payments.commitmentId);

  const payMap = new Map(
    agg.map((a) => {
      const d = a.lastPaidAt;
      const iso = d ? (d instanceof Date ? d : new Date(d)).toISOString() : null;
      return [
        a.commitmentId,
        {
          paymentCount: Number(a.paymentCount) || 0,
          totalPaid: toNumber(a.totalPaid),
          lastPaidAtIso: iso,
        },
      ];
    }),
  );

  return rows.map((r) => {
    const p = payMap.get(r.id);
    return {
      ...r,
      agreementNeedsReview:needsAgreementReview({...r,paid:p?.totalPaid??0}),
      paymentCount: p?.paymentCount ?? 0,
      totalPaid: p?.totalPaid ?? 0,
      lastPaidAtIso: p?.lastPaidAtIso ?? null,
    };
  });
}

export type CommitmentAdminListRow = Awaited<ReturnType<typeof getCommitmentsAdminList>>[number];

export async function nextCommitmentPublicCode(): Promise<string> {
  const db = getDb();
  const rows = await db
    .select({ code: commitments.publicCode })
    .from(commitments)
    .where(sql`${commitments.publicCode} like 'C%'`);
  let max = 0;
  for (const r of rows) {
    if (!r.code) continue;
    const m = /^C(\d+)$/i.exec(r.code);
    if (m) {
      max = Math.max(max, Number.parseInt(m[1], 10));
    }
  }
  return `C${String(max + 1).padStart(3, "0")}`;
}

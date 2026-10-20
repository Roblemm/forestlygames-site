import { paymentAmountUsdSql, amountToUsdSql } from "@/lib/budget/currency-sql";
import { and, eq, inArray, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments, projects, studios } from "@/db/schema";
import { toNumber } from "@/lib/budget/numbers";
import { addDaysIso, advertisingExpenseProjectFilter, notArchivedFilter, todayIso } from "@/lib/budget/query-helpers";
import { getAdvertisingGameFinancials } from "./advertising";

export async function getProjectsWithStudios(opts?: { includeArchived?: boolean }) {
  const db = getDb();
  const includeArchived = opts?.includeArchived ?? false;
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      createdAt: projects.createdAt,
      studioSlug: studios.slug,
      studioName: studios.name,
      projectBudgetAmount: projects.projectBudgetAmount,
      robuxBudgetAlloc: projects.robuxBudgetAlloc,
      usdBudgetSheet: projects.usdBudgetSheet,
      budgetsTotalUsdSheet: projects.budgetsTotalUsdSheet,
      budgetSourceSheet: projects.budgetSourceSheet,
      isOverhead: projects.isOverhead,
      isAdvertising: sql<boolean>`${advertisingExpenseProjectFilter()}`,
      startDate: projects.startDate,
      originalDeadline: projects.originalDeadline,
      targetDeadline: projects.targetDeadline,
      actualReleaseDate: projects.actualReleaseDate,
      projectLead: projects.projectLead,
      notes: projects.notes,
      archivedAt: projects.archivedAt,
    })
    .from(projects)
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(includeArchived ? sql`true` : notArchivedFilter())
    .orderBy(studios.slug, projects.name);

  const projectIds = rows.map((p) => p.id);
  if (projectIds.length === 0) return [];

  const [paidRows, activeCommitmentRows] = await Promise.all([
    db
      .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(and(inArray(commitments.projectId, projectIds), eq(payments.status, "Recorded")))
      .groupBy(commitments.projectId),
    db
      .select({
        id: commitments.id,
        projectId: commitments.projectId,
        amount: sql<string>`${amountToUsdSql(sql`${commitments.amount}`, sql`${commitments.currency}`)}`,
        dueDate: commitments.dueDate,
        status: commitments.status,
      })
      .from(commitments)
      .where(
        and(
          inArray(commitments.projectId, projectIds),
          inArray(commitments.status, ["APPROVED", "PLANNED"]),
        ),
      ),
  ]);

  const activeIds = activeCommitmentRows.map((c) => c.id);
  const paidByCommitmentRows =
    activeIds.length > 0
      ? await db
          .select({
            commitmentId: payments.commitmentId,
            paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
          })
          .from(payments)
          .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
          .where(and(inArray(payments.commitmentId, activeIds), eq(payments.status, "Recorded")))
          .groupBy(payments.commitmentId)
      : [];

  const paidByProject = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const paidByCommitment = Object.fromEntries(
    paidByCommitmentRows.map((r) => [r.commitmentId, toNumber(r.paid)]),
  );
  const today = todayIso();
  const due30 = addDaysIso(30);
  const due60 = addDaysIso(60);
  const advertising = await getAdvertisingGameFinancials(db);

  const liveByProject: Record<
    string,
    {
      livePaidUsd: number;
      liveOpenObligationsUsd: number;
      livePlannedUsd: number;
      liveOverdueUsd: number;
      liveDueNext30Usd: number;
      liveDueNext60Usd: number;
      liveTrackedTotalUsd: number;
    }
  > = {};

  for (const p of rows) {
    liveByProject[p.id] = {
      livePaidUsd: paidByProject[p.id] ?? 0,
      liveOpenObligationsUsd: 0,
      livePlannedUsd: 0,
      liveOverdueUsd: 0,
      liveDueNext30Usd: 0,
      liveDueNext60Usd: 0,
      liveTrackedTotalUsd: paidByProject[p.id] ?? 0,
    };
  }

  for (const c of activeCommitmentRows) {
    const live = liveByProject[c.projectId];
    if (!live) continue;
    const remaining = Math.max(toNumber(c.amount) - (paidByCommitment[c.id] ?? 0), 0);
    if (remaining <= 0) continue;
    live.liveOpenObligationsUsd += remaining;
    if(c.status === "PLANNED") live.livePlannedUsd += remaining;
    if (c.dueDate) {
      if (c.dueDate < today) live.liveOverdueUsd += remaining;
      if (c.dueDate >= today && c.dueDate <= due30) live.liveDueNext30Usd += remaining;
      if (c.dueDate >= today && c.dueDate <= due60) live.liveDueNext60Usd += remaining;
    }
  }

  return rows.map((p) => {
    const live = liveByProject[p.id] ?? {
      livePaidUsd: 0,
      liveOpenObligationsUsd: 0,
      livePlannedUsd: 0,
      liveOverdueUsd: 0,
      liveDueNext30Usd: 0,
      liveDueNext60Usd: 0,
      liveTrackedTotalUsd: 0,
    };
    return {
      ...p,
      ...live,
      ...advertising[p.id],
      liveTrackedTotalUsd: live.livePaidUsd + live.liveOpenObligationsUsd,
    };
  });
}

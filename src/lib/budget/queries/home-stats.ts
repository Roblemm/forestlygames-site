import { and, eq, inArray, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments, projects } from "@/db/schema";
import { toNumber } from "@/lib/budget/numbers";
import { notArchivedFilter } from "@/lib/budget/query-helpers";

export type HomeCommandStats = {
  stillOweTotalUsd: number;
  stillOweLineCount: number;
  activeGameCount: number;
};

export async function getHomeCommandStats(): Promise<HomeCommandStats> {
  const db = getDb();

  const activeGames = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.isOverhead, false), eq(projects.status, "Active"), notArchivedFilter()));

  const rows = await db
    .select({
      id: commitments.id,
      amount: commitments.amount,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .where(
      and(
        inArray(commitments.status, ["APPROVED", "PLANNED"]),
        eq(projects.isOverhead, false),
        notArchivedFilter(),
      ),
    );

  if (rows.length === 0) {
    return {
      stillOweTotalUsd: 0,
      stillOweLineCount: 0,
      activeGameCount: activeGames.length,
    };
  }

  const ids = rows.map((r) => r.id);
  const paidRows = await db
    .select({
      commitmentId: payments.commitmentId,
      paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
    })
    .from(payments)
    .where(and(inArray(payments.commitmentId, ids), eq(payments.status, "Recorded")))
    .groupBy(payments.commitmentId);

  const paidMap = Object.fromEntries(paidRows.map((r) => [r.commitmentId, toNumber(r.paid)]));

  let stillOweTotalUsd = 0;
  let stillOweLineCount = 0;
  for (const r of rows) {
    const remaining = Math.max(toNumber(r.amount) - (paidMap[r.id] ?? 0), 0);
    if (remaining > 0.005) {
      stillOweTotalUsd += remaining;
      stillOweLineCount += 1;
    }
  }

  return {
    stillOweTotalUsd,
    stillOweLineCount,
    activeGameCount: activeGames.length,
  };
}

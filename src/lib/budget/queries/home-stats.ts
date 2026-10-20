import { getFinancialLines, summarizeLines } from "../financial-lines";
import { cents, lineBalance } from "../money";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {ACTIVE_PROJECT_STATUSES} from "@/lib/ops/project-status";
import {studioToday} from "../finance-dates";
export async function getHomeCommandStats() {
  const [lines, active] = await Promise.all([
    getFinancialLines(),
    getDb()
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.isOverhead, false),
          inArray(projects.status, [...ACTIVE_PROJECT_STATUSES]),
          isNull(projects.archivedAt),
        ),
      ),
  ]);
  const totals = summarizeLines(lines),
    today = studioToday();
  const unpaid = lines.filter(
    (line) => lineBalance(line.amount, line.paid, line.status).approved > 0,
  );
  return {
    stillOweTotalUsd: totals.approved,
    plannedTotalUsd: totals.planned,
    stillOweLineCount: unpaid.length,
    activeGameCount: active.length,
    overdueCount: unpaid.filter(
      (line) => line.due_date && line.due_date < today,
    ).length,
    overdueTotalUsd:
      unpaid
        .filter((line) => line.due_date && line.due_date < today)
        .reduce(
          (n, line) => n + Math.max(cents(line.amount) - cents(line.paid), 0),
          0,
        ) / 100,
  };
}
export type HomeCommandStats = Awaited<ReturnType<typeof getHomeCommandStats>>;

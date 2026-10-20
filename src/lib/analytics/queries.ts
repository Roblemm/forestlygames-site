import {isReleasedProject} from "@/lib/ops/project-status";
import { paymentAmountUsdSql } from "@/lib/budget/currency-sql";
import { and, asc, eq, gte, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getDb } from "@/db";
import { advertisingCommitmentAttributions, commitments, payments, projects } from "@/db/schema";
import { advertisingExpenseProjectFilter } from "@/lib/budget/query-helpers";
import { toNumber } from "@/lib/budget/numbers";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function gameAnalyticsFilter() {
  return and(eq(projects.isOverhead, false), isNull(projects.archivedAt));
}

function yearStart(year: number): Date {
  return new Date(`${year}-01-01T00:00:00.000Z`);
}

function yearEndExclusive(year: number): Date {
  return new Date(`${year + 1}-01-01T00:00:00.000Z`);
}

function monthIndexFromDate(value: string | null | undefined, year: number): number | null {
  if (!value) return null;
  const d = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(d.getTime()) || d.getFullYear() !== year) return null;
  return d.getMonth();
}

export type ReleaseTimelineMonth = {
  monthLabel: string;
  actualCount: number;
  targetCount: number;
};

export type ReleaseTimelineProject = {
  id: string;
  name: string;
  status: string;
  startDate: string | null;
  targetDeadline: string | null;
  actualReleaseDate: string | null;
};

export type ReleaseTimelineData = {
  year: number;
  monthly: ReleaseTimelineMonth[];
  projects: ReleaseTimelineProject[];
};

export async function getReleaseTimelineForYear(year: number): Promise<ReleaseTimelineData> {
  const db = getDb();
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      startDate: projects.startDate,
      targetDeadline: projects.targetDeadline,
      actualReleaseDate: projects.actualReleaseDate,
    })
    .from(projects)
    .where(gameAnalyticsFilter())
    .orderBy(asc(projects.name));

  const monthly = MONTH_LABELS.map((monthLabel) => ({
    monthLabel,
    actualCount: 0,
    targetCount: 0,
  }));

  const projectList: ReleaseTimelineProject[] = [];

  for (const row of rows) {

    const isReleased = isReleasedProject(row.status);

    projectList.push({
      id: row.id,
      name: row.name,
      status: row.status,
      startDate: row.startDate,
      targetDeadline: row.targetDeadline,
      actualReleaseDate: row.actualReleaseDate,
    });

    const actualIdx = monthIndexFromDate(row.actualReleaseDate, year);
    if (actualIdx != null) {
      monthly[actualIdx].actualCount += 1;
    }

    if (!isReleased) {
      const targetIdx = monthIndexFromDate(row.targetDeadline, year);
      if (targetIdx != null) {
        monthly[targetIdx].targetCount += 1;
      }
    }
  }

  return { year, monthly, projects: projectList };
}

export type MonthlySpendSeries = {
  projectId: string;
  projectName: string;
  monthlyAmounts: number[];
  yearTotal: number;
};

export type MonthlySpendData = {
  year: number;
  months: string[];
  series: MonthlySpendSeries[];
  monthlyTotals: number[];
  yearTotal: number;
};

export async function getMonthlySpendByProject(year: number): Promise<MonthlySpendData> {
  const db = getDb();
  const originalGame = alias(projects, "advertising_chart_game");
  const attributedProjectId = sql<string>`coalesce(${advertisingCommitmentAttributions.gameProjectId},${commitments.projectId})`;
  const attributedProjectName = sql<string>`coalesce(${originalGame.name},${projects.name})`;
  const rows = await db
    .select({
      monthKey: sql<string>`to_char(date_trunc('month', ${payments.paidAt}), 'YYYY-MM')`,
      projectId: attributedProjectId,
      projectName: attributedProjectName,
      total: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
    })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .leftJoin(advertisingCommitmentAttributions, eq(advertisingCommitmentAttributions.commitmentId, commitments.id))
    .leftJoin(originalGame, eq(originalGame.id, advertisingCommitmentAttributions.gameProjectId))
    .where(
      and(
        or(eq(projects.isOverhead, false), advertisingExpenseProjectFilter()),
        eq(payments.status, "Recorded"),
        gte(payments.paidAt, yearStart(year)),
        lt(payments.paidAt, yearEndExclusive(year)),
      ),
    )
    .groupBy(
      sql`date_trunc('month', ${payments.paidAt})`,
      attributedProjectId,
      attributedProjectName,
    )
    .orderBy(asc(attributedProjectName));

  const byProject = new Map<string, MonthlySpendSeries>();

  for (const row of rows) {
    const [, monthStr] = row.monthKey.split("-");
    const monthIdx = Number.parseInt(monthStr, 10) - 1;
    if (monthIdx < 0 || monthIdx > 11) continue;

    const amount = toNumber(row.total);
    let series = byProject.get(row.projectId);
    if (!series) {
      series = {
        projectId: row.projectId,
        projectName: row.projectName,
        monthlyAmounts: Array.from({ length: 12 }, () => 0),
        yearTotal: 0,
      };
      byProject.set(row.projectId, series);
    }
    series.monthlyAmounts[monthIdx] += amount;
    series.yearTotal += amount;
  }

  const series = [...byProject.values()].sort((a, b) => b.yearTotal - a.yearTotal);
  const monthlyTotals = Array.from({ length: 12 }, (_, i) =>
    series.reduce((sum, s) => sum + s.monthlyAmounts[i], 0),
  );
  const yearTotal = monthlyTotals.reduce((sum, n) => sum + n, 0);

  return {
    year,
    months: [...MONTH_LABELS],
    series,
    monthlyTotals,
    yearTotal,
  };
}

export type UnreleasedActiveSpan = {
  id: string;
  name: string;
  status: string;
  startDate: string | null;
  activeDays: number;
  targetDeadline: string | null;
};

export async function getUnreleasedActiveSpans(): Promise<UnreleasedActiveSpan[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      startDate: projects.startDate,
      targetDeadline: projects.targetDeadline,
      activeDays: sql<number>`greatest(0, (current_date - coalesce(${projects.startDate}, ${projects.createdAt}::date))::int)`,
    })
    .from(projects)
    .where(
      and(
        gameAnalyticsFilter(),
        notInArray(projects.status, ["Released", "Updating", "Paused", "Cancelled"]),
      ),
    )
    .orderBy(sql`greatest(0, (current_date - coalesce(${projects.startDate}, ${projects.createdAt}::date))::int) desc`);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    startDate: row.startDate,
    activeDays: row.activeDays ?? 0,
    targetDeadline: row.targetDeadline,
  }));
}

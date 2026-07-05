import { and, eq, gte, inArray, lte, ne, notInArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments, projects, studios } from "@/db/schema";
import { isAgreementReviewablePersonLabel } from "@/lib/commitment-person-slot";
import { PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY } from "@/lib/budget/coffee-gmg-fund";
import { toNumber } from "@/lib/budget/numbers";
import { gmgPaymentProjectFilter, notArchivedFilter } from "@/lib/budget/query-helpers";
import { getBudgetSettingsMap } from "@/lib/budget/queries/reference";

export type GmgKpis = {
  cap: number;
  paidAllSourcesSoFar: number;
  coffeePaidSoFar: number;
  coffeePaidSourceConfigured: boolean;
  coffeePaidSourceAccount: string;
  budgetedGamesUsd: number;
  unallocatedToGames: number;
  leftAfterCoffeePayouts: number;
  leftAfterProjectBudgets: number;
  leftAfterDetailedCommitments: number;
};

async function getStudioBySlug(slug: string) {
  const db = getDb();
  const [row] = await db.select().from(studios).where(eq(studios.slug, slug)).limit(1);
  return row ?? null;
}

export async function getGmgKpis(): Promise<GmgKpis | null> {
  const db = getDb();
  const gmg = await getStudioBySlug("gmg");
  if (!gmg || gmg.budgetPolicy !== "hard_cap") {
    return null;
  }
  const cap = toNumber(gmg.overallCapAmount);
  const settings = await getBudgetSettingsMap();
  const coffeeAccount = (settings[PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY] ?? "").trim();
  const coffeePaidSourceConfigured = coffeeAccount.length > 0;

  const [{ paidTotal }] = await db
    .select({
      paidTotal: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
    })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(and(gmgPaymentProjectFilter(), eq(payments.status, "Recorded")));

  let coffeePaidTotal = "0";
  if (coffeePaidSourceConfigured) {
    const [row] = await db
      .select({
        coffeePaid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .innerJoin(projects, eq(commitments.projectId, projects.id))
      .innerJoin(studios, eq(projects.owningStudioId, studios.id))
      .where(
        and(gmgPaymentProjectFilter(), eq(payments.status, "Recorded"), eq(payments.method, coffeeAccount)),
      );
    coffeePaidTotal = row?.coffeePaid ?? "0";
  }

  const [{ allocTotal }] = await db
    .select({
      allocTotal: sql<string>`coalesce(sum(${projects.projectBudgetAmount})::numeric, 0)`,
    })
    .from(projects)
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(
      and(
        eq(studios.slug, "gmg"),
        eq(projects.countsAgainstStudioCap, true),
        eq(projects.isOverhead, false),
        ne(projects.budgetRule, "paid_only"),
        ne(projects.status, "Cancelled"),
        notArchivedFilter(),
      ),
    );

  const [{ detailedTotal }] = await db
    .select({
      detailedTotal: sql<string>`coalesce(sum(${commitments.amount})::numeric, 0)`,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(
      and(
        eq(studios.slug, "gmg"),
        eq(projects.countsAgainstStudioCap, true),
        eq(projects.isOverhead, false),
        ne(projects.budgetRule, "paid_only"),
        ne(commitments.status, "CANCELLED"),
        notArchivedFilter(),
      ),
    );

  const paid = toNumber(paidTotal);
  const coffeePaid = toNumber(coffeePaidTotal);
  const alloc = toNumber(allocTotal);
  const detailed = toNumber(detailedTotal);
  const unallocated = cap - alloc;

  return {
    cap,
    paidAllSourcesSoFar: paid,
    coffeePaidSoFar: coffeePaid,
    coffeePaidSourceConfigured,
    coffeePaidSourceAccount: coffeeAccount,
    budgetedGamesUsd: alloc,
    unallocatedToGames: unallocated,
    leftAfterCoffeePayouts: cap - coffeePaid,
    leftAfterProjectBudgets: unallocated,
    leftAfterDetailedCommitments: cap - detailed,
  };
}

export type DueObligation = {
  id: string;
  projectId: string;
  projectName: string;
  personLabel: string;
  amountRemaining: number;
  dueDate: string | null;
  publicCode: string | null;
  agreementNeedsReview: boolean;
};

export async function getDueSoon(days: number): Promise<DueObligation[]> {
  const db = getDb();
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + days);
  const startStr = start.toISOString().slice(0, 10);
  const endStr = end.toISOString().slice(0, 10);

  const rows = await db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      personLabel: commitments.personLabel,
      amount: commitments.amount,
      publicCode: commitments.publicCode,
      dueDate: commitments.dueDate,
      agreementNeedsReview: commitments.agreementNeedsReview,
      commitmentId: commitments.id,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .where(
      and(
        inArray(commitments.status, ["APPROVED", "PLANNED"]),
        eq(projects.isOverhead, false),
        notArchivedFilter(),
        sql`${commitments.dueDate} is not null`,
        gte(commitments.dueDate, startStr),
        lte(commitments.dueDate, endStr),
      ),
    )
    .orderBy(commitments.dueDate);

  const ids = rows.map((r) => r.commitmentId);
  let paidMap: Record<string, number> = {};
  if (ids.length > 0) {
    const paidRows = await db
    .select({
        commitmentId: payments.commitmentId,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
    .from(payments)
    .where(and(inArray(payments.commitmentId, ids), eq(payments.status, "Recorded")))
    .groupBy(payments.commitmentId);
    paidMap = Object.fromEntries(paidRows.map((r) => [r.commitmentId, toNumber(r.paid)]));
  }

  const results: DueObligation[] = [];
  for (const r of rows) {
    const paid = paidMap[r.commitmentId] ?? 0;
    const remaining = toNumber(r.amount) - paid;
    if (remaining <= 0) continue;
    results.push({
      id: r.commitmentId,
      projectId: r.projectId,
      projectName: r.projectName,
      personLabel: r.personLabel,
      amountRemaining: remaining,
      dueDate: r.dueDate,
      publicCode: r.publicCode,
      agreementNeedsReview: r.agreementNeedsReview,
    });
  }
  return results;
}

export async function getAgreementNeedsReview() {
  const db = getDb();
  const rows = await db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      projectIsOverhead: projects.isOverhead,
      personLabel: commitments.personLabel,
      publicCode: commitments.publicCode,
      id: commitments.id,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .where(and(eq(commitments.agreementNeedsReview, true), notArchivedFilter()))
    .orderBy(projects.name);
  return rows.filter((row) => isAgreementReviewablePersonLabel(row.personLabel));
}

export type ProjectPressure = {
  id: string;
  name: string;
  status: string;
  targetDeadline: string | null;
  budget: number;
  robuxBudgetNative: number;
  paid: number;
  detailedUsedReserved: number;
  remaining: number;
  studioSlug: string;
  studioName: string;
};

async function computeProjectPressure(whereCond: SQL): Promise<ProjectPressure[]> {
  const db = getDb();
  const prows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      targetDeadline: projects.targetDeadline,
      budget: projects.projectBudgetAmount,
      robuxBudgetAlloc: projects.robuxBudgetAlloc,
      studioSlug: studios.slug,
      studioName: studios.name,
    })
    .from(projects)
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(and(whereCond, notArchivedFilter()))
    .orderBy(studios.slug, projects.name);

  const projectIds = prows.map((p) => p.id);
  if (projectIds.length === 0) return [];

  const paidRows = await db
    .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .where(
      and(inArray(commitments.projectId, projectIds), ne(commitments.status, "CANCELLED"), eq(payments.status, "Recorded")),
    )
    .groupBy(commitments.projectId);

  const detailedRows = await db
    .select({
      projectId: commitments.projectId,
      detailed: sql<string>`coalesce(sum(${commitments.amount})::numeric, 0)`,
    })
    .from(commitments)
    .where(and(inArray(commitments.projectId, projectIds), notInArray(commitments.status, ["PAID", "CANCELLED"])))
    .groupBy(commitments.projectId);

  const paidMap = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const detailedMap = Object.fromEntries(detailedRows.map((r) => [r.projectId, toNumber(r.detailed)]));

  return prows.map((p) => {
    const budget = toNumber(p.budget);
    const paidN = paidMap[p.id] ?? 0;
    const detailedN = detailedMap[p.id] ?? 0;
    return {
      id: p.id,
      name: p.name,
      status: p.status,
      targetDeadline: p.targetDeadline,
      budget,
      robuxBudgetNative: toNumber(p.robuxBudgetAlloc),
      paid: paidN,
      detailedUsedReserved: detailedN,
      remaining: budget - paidN - detailedN,
      studioSlug: p.studioSlug,
      studioName: p.studioName,
    };
  });
}

export async function getProjectBudgetPressure(): Promise<ProjectPressure[]> {
  return computeProjectPressure(eq(projects.isOverhead, false));
}

export async function getOverheadBudgetPressure(): Promise<ProjectPressure[]> {
  return computeProjectPressure(eq(projects.isOverhead, true));
}

export type StudioProjectRow = {
  id: string;
  studioSlug: string;
  projectName: string;
  status: string;
  budget: number;
  paid: number;
  detailed: number;
  capReserve: number;
  budgetRule: "normal" | "paid_only";
};

export async function getStudioProjectGrid(): Promise<StudioProjectRow[]> {
  const db = getDb();
  const prows = await db
    .select({
      id: projects.id,
      studioSlug: studios.slug,
      projectName: projects.name,
      status: projects.status,
      budget: projects.projectBudgetAmount,
      capReserve: projects.studioCapReserve,
      budgetRule: projects.budgetRule,
    })
    .from(projects)
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(and(eq(studios.slug, "gmg"), eq(projects.isOverhead, false), notArchivedFilter()))
    .orderBy(projects.name);

  const projectIds = prows.map((p) => p.id);
  if (projectIds.length === 0) return [];

  const paidRows = await db
    .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .where(and(inArray(commitments.projectId, projectIds), eq(payments.status, "Recorded")))
    .groupBy(commitments.projectId);

  const detailedRows = await db
    .select({
      projectId: commitments.projectId,
      detailed: sql<string>`coalesce(sum(${commitments.amount})::numeric, 0)`,
    })
    .from(commitments)
    .where(inArray(commitments.projectId, projectIds))
    .groupBy(commitments.projectId);

  const paidMap = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const detailedMap = Object.fromEntries(detailedRows.map((r) => [r.projectId, toNumber(r.detailed)]));

  return prows.map((p) => ({
    id: p.id,
    studioSlug: p.studioSlug,
    projectName: p.projectName,
    status: p.status,
    budget: toNumber(p.budget),
    paid: paidMap[p.id] ?? 0,
    detailed: detailedMap[p.id] ?? 0,
    capReserve: toNumber(p.capReserve),
    budgetRule: p.budgetRule,
  }));
}

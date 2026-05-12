import { and, asc, desc, eq, gte, inArray, lte, ne, notInArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { getDb } from "@/db";
import {
  budgetSettings,
  commitments,
  fundingSources,
  ledgerAccounts,
  payments,
  projects,
  resourceLines,
  studios,
} from "@/db/schema";
import { PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY } from "@/lib/budget/coffee-gmg-fund";

export function toNumber(value: string | null | undefined): number {
  if (value == null || value === "") {
    return 0;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** PartnerStudio projects whose payments count toward “Paid So Far” */
function gmgPaymentProjectFilter() {
  return and(
    eq(studios.slug, "gmg"),
    eq(projects.countsAgainstStudioCap, true),
    eq(projects.isOverhead, false),
  );
}

export async function getStudios() {
  const db = getDb();
  return db.select().from(studios).orderBy(studios.slug);
}

export async function getProjectById(id: string) {
  const db = getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!p) return null;
  const [s] = await db.select().from(studios).where(eq(studios.id, p.owningStudioId)).limit(1);
  return { project: p, studio: s ?? null };
}

export async function getCommitmentsForProject(projectId: string) {
  const db = getDb();
  return db
    .select()
    .from(commitments)
    .where(eq(commitments.projectId, projectId))
    .orderBy(asc(commitments.dueDate), asc(commitments.createdAt));
}

export async function getPaymentsForCommitment(commitmentId: string) {
  const db = getDb();
  return db
    .select()
    .from(payments)
    .where(eq(payments.commitmentId, commitmentId))
    .orderBy(payments.paidAt);
}

export async function getCommitmentsWithPaymentsForProject(projectId: string) {
  const db = getDb();
  const coms = await db
    .select()
    .from(commitments)
    .where(eq(commitments.projectId, projectId))
    .orderBy(asc(commitments.dueDate), asc(commitments.createdAt));
  if (coms.length === 0) return [];
  const ids = coms.map((c) => c.id);
  const pays = await db
    .select()
    .from(payments)
    .where(inArray(payments.commitmentId, ids))
    .orderBy(payments.paidAt);
  const byC = new Map<string, (typeof pays)[number][]>();
  for (const p of pays) {
    const arr = byC.get(p.commitmentId) ?? [];
    arr.push(p);
    byC.set(p.commitmentId, arr);
  }
  return coms.map((c) => {
    const list = byC.get(c.id) ?? [];
    const paid = list.reduce((s, p) => s + toNumber(p.amount), 0);
    return { commitment: c, payments: list, paid };
  });
}

export async function getProjectsForFilter() {
  const db = getDb();
  return db.select({ id: projects.id, name: projects.name }).from(projects).orderBy(projects.name);
}

export async function getStudioBySlug(slug: string) {
  const db = getDb();
  const [row] = await db.select().from(studios).where(eq(studios.slug, slug)).limit(1);
  return row ?? null;
}

export type GmgKpis = {
  cap: number;
  /** All recorded payments (any payment method) on PartnerStudio cap-eligible game projects. */
  paidAllSourcesSoFar: number;
  /** Payments where `method` matches `PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY`; 0 if that setting is unset. */
  coffeePaidSoFar: number;
  /** True when `gmg_cap_paid_source_account` is set to a non-empty string in `budget_settings`. */
  coffeePaidSourceConfigured: boolean;
  /** Sum of per-game USD budget fields (`project_budget_amount`) for PartnerStudio games. */
  budgetedGamesUsd: number;
  /** `cap - budgetedGamesUsd` — cap not yet assigned to game budgets on the sheet. */
  unallocatedToGames: number;
  /** `cap - coffeePaidSoFar`. */
  leftAfterCoffeePayouts: number;
  leftAfterProjectBudgets: number;
  leftAfterDetailedCommitments: number;
};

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
    .where(gmgPaymentProjectFilter());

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
      .where(and(gmgPaymentProjectFilter(), eq(payments.method, coffeeAccount)));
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
      .where(inArray(payments.commitmentId, ids))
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
  return db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      personLabel: commitments.personLabel,
      publicCode: commitments.publicCode,
      id: commitments.id,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .where(and(eq(commitments.agreementNeedsReview, true), eq(projects.isOverhead, false)))
    .orderBy(projects.name);
}

export type ProjectPressure = {
  id: string;
  name: string;
  status: string;
  budget: number;
  robuxBudgetNative: number;
  paid: number;
  detailedUsedReserved: number;
  remaining: number;
  studioSlug: string;
  studioName: string;
};

export async function getProjectBudgetPressure(): Promise<ProjectPressure[]> {
  return computeProjectPressure(eq(projects.isOverhead, false));
}

/** Overhead / internal rows (same shape as game pressure for dashboard card). */
export async function getOverheadBudgetPressure(): Promise<ProjectPressure[]> {
  return computeProjectPressure(eq(projects.isOverhead, true));
}

async function computeProjectPressure(whereCond: SQL): Promise<ProjectPressure[]> {
  const db = getDb();
  const prows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      budget: projects.projectBudgetAmount,
      robuxBudgetAlloc: projects.robuxBudgetAlloc,
      studioSlug: studios.slug,
      studioName: studios.name,
    })
    .from(projects)
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(whereCond)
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
    .where(and(inArray(commitments.projectId, projectIds), ne(commitments.status, "CANCELLED")))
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
    .where(and(eq(studios.slug, "gmg"), eq(projects.isOverhead, false)))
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
    .where(inArray(commitments.projectId, projectIds))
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

export async function getResourceLines() {
  const db = getDb();
  return db.select().from(resourceLines).orderBy(resourceLines.sortOrder, resourceLines.ownerLabel);
}

export async function getLedgerAccounts() {
  const db = getDb();
  return db.select().from(ledgerAccounts).orderBy(ledgerAccounts.sortOrder, ledgerAccounts.accountName);
}

export async function getBudgetSettingsMap(): Promise<Record<string, string>> {
  const db = getDb();
  const rows = await db.select().from(budgetSettings);
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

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
    .where(inArray(payments.commitmentId, ids))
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
      paymentCount: p?.paymentCount ?? 0,
      totalPaid: p?.totalPaid ?? 0,
      lastPaidAtIso: p?.lastPaidAtIso ?? null,
    };
  });
}

export type CommitmentAdminListRow = Awaited<ReturnType<typeof getCommitmentsAdminList>>[number];

export async function getFundingSources() {
  const db = getDb();
  return db.select().from(fundingSources).orderBy(fundingSources.name);
}

export async function getPaymentsHistory(limit = 400, projectId?: string | null) {
  const db = getDb();
  return db
    .select({
      id: payments.id,
      amount: payments.amount,
      paidAt: payments.paidAt,
      method: payments.method,
      reference: payments.reference,
      notes: payments.notes,
      commitmentId: commitments.id,
      personLabel: commitments.personLabel,
      projectId: projects.id,
      projectName: projects.name,
      studioSlug: studios.slug,
      studioName: studios.name,
    })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(projectId ? eq(projects.id, projectId) : sql`true`)
    .orderBy(desc(payments.paidAt))
    .limit(limit);
}

export async function getOpenCommitmentCountsByProject(): Promise<Record<string, number>> {
  const db = getDb();
  const rows = await db
    .select({
      projectId: commitments.projectId,
      cnt: sql<number>`count(*)::int`,
    })
    .from(commitments)
    .where(inArray(commitments.status, ["APPROVED", "PLANNED"]))
    .groupBy(commitments.projectId);
  return Object.fromEntries(rows.map((r) => [r.projectId, r.cnt]));
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getProjectsWithStudios() {
  const db = getDb();
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      studioSlug: studios.slug,
      studioName: studios.name,
      projectBudgetAmount: projects.projectBudgetAmount,
      robuxBudgetAlloc: projects.robuxBudgetAlloc,
      usdBudgetSheet: projects.usdBudgetSheet,
      budgetsTotalUsdSheet: projects.budgetsTotalUsdSheet,
      budgetSourceSheet: projects.budgetSourceSheet,
      isOverhead: projects.isOverhead,
    })
    .from(projects)
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .orderBy(studios.slug, projects.name);

  const projectIds = rows.map((p) => p.id);
  if (projectIds.length === 0) return [];

  const [paidRows, activeCommitmentRows] = await Promise.all([
    db
      .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(inArray(commitments.projectId, projectIds))
      .groupBy(commitments.projectId),
    db
      .select({
        id: commitments.id,
        projectId: commitments.projectId,
        amount: commitments.amount,
        dueDate: commitments.dueDate,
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
            paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
          })
          .from(payments)
          .where(inArray(payments.commitmentId, activeIds))
          .groupBy(payments.commitmentId)
      : [];

  const paidByProject = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const paidByCommitment = Object.fromEntries(
    paidByCommitmentRows.map((r) => [r.commitmentId, toNumber(r.paid)]),
  );
  const today = todayIso();
  const due30 = addDaysIso(30);
  const due60 = addDaysIso(60);

  const liveByProject: Record<
    string,
    {
      livePaidUsd: number;
      liveOpenObligationsUsd: number;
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
    if (remaining <= 0.005) continue;
    live.liveOpenObligationsUsd += remaining;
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
      liveOverdueUsd: 0,
      liveDueNext30Usd: 0,
      liveDueNext60Usd: 0,
      liveTrackedTotalUsd: 0,
    };
    return {
      ...p,
      ...live,
      liveTrackedTotalUsd: live.livePaidUsd + live.liveOpenObligationsUsd,
    };
  });
}

export async function getCommitmentByPublicCode(code: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(commitments)
    .where(eq(commitments.publicCode, code))
    .limit(1);
  return row ?? null;
}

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

/** Resolved Robux → USD conversion rate from `budget_settings`. Falls back to 0.0035. */
export async function getRobuxToUsdRate(): Promise<number> {
  const settings = await getBudgetSettingsMap();
  const raw = Number(settings["robux_to_usd"] ?? "0.0035");
  return Number.isFinite(raw) && raw > 0 ? raw : 0.0035;
}

export type WizardProjectRow = {
  id: string;
  name: string;
  status: string;
  isOverhead: boolean;
  remainingBudget: number | null;
  openCommitmentCount?: number;
};

/** Hire-eligible game projects: active games, plus released games that still have available budget. */
export async function getHireableProjectsForStudio(slug: string): Promise<WizardProjectRow[]> {
  const db = getDb();
  const [studio] = await db.select().from(studios).where(eq(studios.slug, slug)).limit(1);
  if (!studio) return [];
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      isOverhead: projects.isOverhead,
      budget: projects.projectBudgetAmount,
    })
    .from(projects)
    .where(
      and(
        eq(projects.owningStudioId, studio.id),
        eq(projects.isOverhead, false),
        inArray(projects.status, ["Active", "Released"]),
      ),
    )
    .orderBy(asc(projects.isOverhead), asc(projects.name));
  if (rows.length === 0) return [];

  const projectIds = rows.map((r) => r.id);
  const [paidRows, detailedRows] = await Promise.all([
    db
      .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(and(inArray(commitments.projectId, projectIds), ne(commitments.status, "CANCELLED")))
      .groupBy(commitments.projectId),
    db
      .select({
        projectId: commitments.projectId,
        detailed: sql<string>`coalesce(sum(${commitments.amount})::numeric, 0)`,
      })
      .from(commitments)
      .where(and(inArray(commitments.projectId, projectIds), notInArray(commitments.status, ["PAID", "CANCELLED"])))
      .groupBy(commitments.projectId),
  ]);

  const paidMap = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const detailedMap = Object.fromEntries(detailedRows.map((r) => [r.projectId, toNumber(r.detailed)]));

  return rows
    .map((r) => {
      const budget = toNumber(r.budget);
      const remainingBudget = budget - (paidMap[r.id] ?? 0) - (detailedMap[r.id] ?? 0);
      return {
        id: r.id,
        name: r.name,
        status: r.status,
        isOverhead: Boolean(r.isOverhead),
        remainingBudget,
      };
    })
    .filter((r) => r.status === "Active" || r.remainingBudget > 0);
}

/** Projects that currently have approved, unpaid commitments, regardless of project status. */
export async function getPayableProjectsForStudio(slug: string): Promise<WizardProjectRow[]> {
  const db = getDb();
  const [studio] = await db.select().from(studios).where(eq(studios.slug, slug)).limit(1);
  if (!studio) return [];

  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      isOverhead: projects.isOverhead,
      commitmentId: commitments.id,
      commitmentAmount: commitments.amount,
      paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
    })
    .from(projects)
    .innerJoin(commitments, eq(commitments.projectId, projects.id))
    .leftJoin(payments, eq(payments.commitmentId, commitments.id))
    .where(and(eq(projects.owningStudioId, studio.id), eq(commitments.status, "APPROVED")))
    .groupBy(projects.id, projects.name, projects.status, projects.isOverhead, commitments.id, commitments.amount)
    .orderBy(asc(projects.isOverhead), asc(projects.name));

  const byProject = new Map<string, WizardProjectRow>();
  for (const r of rows) {
    const remaining = toNumber(r.commitmentAmount) - toNumber(r.paid);
    if (remaining <= 0.005) continue;
    const existing = byProject.get(r.id);
    if (existing) {
      existing.openCommitmentCount = (existing.openCommitmentCount ?? 0) + 1;
      existing.remainingBudget = (existing.remainingBudget ?? 0) + remaining;
      continue;
    }
    byProject.set(r.id, {
      id: r.id,
      name: r.name,
      status: r.status,
      isOverhead: Boolean(r.isOverhead),
      remainingBudget: remaining,
      openCommitmentCount: 1,
    });
  }

  return [...byProject.values()];
}

/** Backwards-compatible alias for older callers. */
export async function getProjectsForStudio(slug: string): Promise<WizardProjectRow[]> {
  return getHireableProjectsForStudio(slug);
}

export type OpenCommitmentRow = {
  id: string;
  publicCode: string | null;
  personLabel: string;
  amountUsdEquivalent: number;
  currency: string;
  paid: number;
  remainingUsd: number;
  status: string;
  dueDate: string | null;
};

/** Payable commitments for a project, with remaining balances. Mirrors admin: APPROVED and unpaid. */
export async function getOpenCommitmentsForProject(
  projectId: string,
): Promise<OpenCommitmentRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: commitments.id,
      publicCode: commitments.publicCode,
      personLabel: commitments.personLabel,
      amount: commitments.amount,
      currency: commitments.currency,
      status: commitments.status,
      dueDate: commitments.dueDate,
    })
    .from(commitments)
    .where(
      and(
        eq(commitments.projectId, projectId),
        eq(commitments.status, "APPROVED"),
      ),
    )
    .orderBy(asc(commitments.dueDate), asc(commitments.publicCode));

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const paidRows = await db
    .select({
      commitmentId: payments.commitmentId,
      paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
    })
    .from(payments)
    .where(inArray(payments.commitmentId, ids))
    .groupBy(payments.commitmentId);

  const paidMap = new Map<string, number>();
  for (const r of paidRows) paidMap.set(r.commitmentId, toNumber(r.paid));

  return rows
    .map((r) => {
      const amount = toNumber(r.amount);
      const paid = paidMap.get(r.id) ?? 0;
      return {
        id: r.id,
        publicCode: r.publicCode,
        personLabel: r.personLabel,
        amountUsdEquivalent: amount,
        currency: r.currency ?? "USD",
        paid,
        remainingUsd: Math.max(amount - paid, 0),
        status: r.status,
        dueDate: r.dueDate,
      };
    })
    .filter((r) => r.remainingUsd > 0.005);
}

/** Per-studio rollup of budget, paid, reserved, and unallocated cap. */
export type StudioOverview = {
  id: string;
  slug: string;
  name: string;
  budgetPolicy: "flexible" | "hard_cap";
  cap: number;
  allocated: number;
  paid: number;
  detailedReserved: number;
  unallocated: number;
  projectCount: number;
};

export async function getStudioOverviews(slug?: string): Promise<StudioOverview[]> {
  const db = getDb();
  const studioRows = slug
    ? await db.select().from(studios).where(eq(studios.slug, slug))
    : await db.select().from(studios).orderBy(studios.slug);
  if (studioRows.length === 0) return [];

  const studioIds = studioRows.map((s) => s.id);

  const projectRows = await db
    .select({
      id: projects.id,
      owningStudioId: projects.owningStudioId,
      budget: projects.projectBudgetAmount,
      countsAgainstStudioCap: projects.countsAgainstStudioCap,
      budgetRule: projects.budgetRule,
      status: projects.status,
      isOverhead: projects.isOverhead,
    })
    .from(projects)
    .where(inArray(projects.owningStudioId, studioIds));

  const allProjectIds = projectRows.map((p) => p.id);
  const paidMap: Record<string, number> = {};
  const detailedMap: Record<string, number> = {};
  if (allProjectIds.length > 0) {
    const paidRows = await db
      .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(inArray(commitments.projectId, allProjectIds))
      .groupBy(commitments.projectId);
    for (const r of paidRows) paidMap[r.projectId] = toNumber(r.paid);

    const detailedRows = await db
      .select({
        projectId: commitments.projectId,
        detailed: sql<string>`coalesce(sum(${commitments.amount})::numeric, 0)`,
      })
      .from(commitments)
      .where(
        and(
          inArray(commitments.projectId, allProjectIds),
          notInArray(commitments.status, ["PAID", "CANCELLED"]),
        ),
      )
      .groupBy(commitments.projectId);
    for (const r of detailedRows) detailedMap[r.projectId] = toNumber(r.detailed);
  }

  return studioRows.map((s) => {
    const owned = projectRows.filter((p) => p.owningStudioId === s.id);
    const allocated = owned
      .filter(
        (p) =>
          p.countsAgainstStudioCap &&
          p.budgetRule !== "paid_only" &&
          p.status !== "Cancelled" &&
          !p.isOverhead,
      )
      .reduce((sum, p) => sum + toNumber(p.budget), 0);
    const paid = owned.reduce((sum, p) => sum + (paidMap[p.id] ?? 0), 0);
    const detailedReserved = owned.reduce((sum, p) => sum + (detailedMap[p.id] ?? 0), 0);
    const cap = toNumber(s.overallCapAmount);
    const unallocated = s.budgetPolicy === "hard_cap" ? cap - allocated : 0;
    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      budgetPolicy: s.budgetPolicy,
      cap,
      allocated,
      paid,
      detailedReserved,
      unallocated,
      projectCount: owned.filter((p) => !p.isOverhead).length,
    };
  });
}

export type StudioProjectDetail = {
  id: string;
  name: string;
  status: string;
  budget: number;
  paid: number;
  detailed: number;
  fundingSourceName: string | null;
};

export type FundingSourceTotal = {
  name: string;
  paid: number;
  budgeted: number;
};

export type LedgerAccountUtilization = {
  paid: number;
  budgeted: number;
};

export type StudioDetail = {
  overview: StudioOverview;
  projects: StudioProjectDetail[];
  fundingSources: FundingSourceTotal[];
};

export async function getStudioDetail(slug: string): Promise<StudioDetail | null> {
  const [overview] = await getStudioOverviews(slug);
  if (!overview) return null;

  const db = getDb();

  const projectRows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      budget: projects.projectBudgetAmount,
      fundingSourceName: fundingSources.name,
      isOverhead: projects.isOverhead,
    })
    .from(projects)
    .leftJoin(fundingSources, eq(projects.fundingSourceId, fundingSources.id))
    .where(and(eq(projects.owningStudioId, overview.id), eq(projects.isOverhead, false)))
    .orderBy(projects.name);

  const projectIds = projectRows.map((p) => p.id);
  const paidMap: Record<string, number> = {};
  const detailedMap: Record<string, number> = {};

  if (projectIds.length > 0) {
    const paidRows = await db
      .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(inArray(commitments.projectId, projectIds))
      .groupBy(commitments.projectId);
    for (const r of paidRows) paidMap[r.projectId] = toNumber(r.paid);

    const detailedRows = await db
      .select({
        projectId: commitments.projectId,
        detailed: sql<string>`coalesce(sum(${commitments.amount})::numeric, 0)`,
      })
      .from(commitments)
      .where(
        and(
          inArray(commitments.projectId, projectIds),
          notInArray(commitments.status, ["PAID", "CANCELLED"]),
        ),
      )
      .groupBy(commitments.projectId);
    for (const r of detailedRows) detailedMap[r.projectId] = toNumber(r.detailed);
  }

  const projectsOut: StudioProjectDetail[] = projectRows.map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    budget: toNumber(p.budget),
    paid: paidMap[p.id] ?? 0,
    detailed: detailedMap[p.id] ?? 0,
    fundingSourceName: p.fundingSourceName,
  }));

  const fundingMap = new Map<string, FundingSourceTotal>();
  for (const p of projectsOut) {
    const key = p.fundingSourceName ?? "Unassigned";
    const entry = fundingMap.get(key) ?? { name: key, paid: 0, budgeted: 0 };
    entry.paid += p.paid;
    entry.budgeted += p.budget;
    fundingMap.set(key, entry);
  }
  const fundingSourcesOut = [...fundingMap.values()].sort((a, b) => b.paid - a.paid);

  return { overview, projects: projectsOut, fundingSources: fundingSourcesOut };
}

export async function getLedgerAccountUtilization(): Promise<Record<string, LedgerAccountUtilization>> {
  const db = getDb();
  const [settings, gmg, paidRows, budgetRows] = await Promise.all([
    getBudgetSettingsMap(),
    getGmgKpis(),
    db
      .select({
        method: payments.method,
        paid: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(and(sql`${payments.method} is not null`, ne(commitments.status, "CANCELLED")))
      .groupBy(payments.method),
    db
      .select({
        name: fundingSources.name,
        budgeted: sql<string>`coalesce(sum(${projects.projectBudgetAmount})::numeric, 0)`,
      })
      .from(projects)
      .innerJoin(fundingSources, eq(projects.fundingSourceId, fundingSources.id))
      .where(
        and(
          eq(projects.isOverhead, false),
          ne(projects.status, "Cancelled"),
          ne(projects.budgetRule, "paid_only"),
        ),
      )
      .groupBy(fundingSources.name),
  ]);

  const map: Record<string, LedgerAccountUtilization> = {};
  const ensure = (name: string) => {
    map[name] ??= { paid: 0, budgeted: 0 };
    return map[name];
  };

  for (const row of paidRows) {
    const method = row.method?.trim();
    if (!method) continue;
    ensure(method).paid += toNumber(row.paid);
  }

  for (const row of budgetRows) {
    const name = row.name?.trim();
    if (!name) continue;
    ensure(name).budgeted += toNumber(row.budgeted);
  }

  const coffeeAccount = (settings[PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY] ?? "").trim();
  if (coffeeAccount && gmg) {
    map[coffeeAccount] = {
      paid: gmg.coffeePaidSoFar,
      budgeted: gmg.budgetedGamesUsd,
    };
  }

  return map;
}

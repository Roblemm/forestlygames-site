import { robuxToUsdRate } from "@/lib/budget/currency";
import { paymentAmountUsdSql, amountToUsdSql } from "@/lib/budget/currency-sql";
import { remainingCommitmentSql } from "@/lib/budget/remaining-sql";
import { and, asc, desc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, fundingSources, openRoles, payments, projects, studios } from "@/db/schema";
import { PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY } from "@/lib/budget/coffee-gmg-fund";
import { toNumber } from "@/lib/budget/numbers";
import { notArchivedFilter } from "@/lib/budget/query-helpers";
import { getBudgetSettingsMap } from "@/lib/budget/queries/reference";
import { getGmgKpis } from "@/lib/budget/queries/overview";
import { getAdvertisingGameFinancials } from "./advertising";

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

export async function getCommitmentByPublicCode(code: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(commitments)
    .where(eq(commitments.publicCode, code))
    .limit(1);
  return row ?? null;
}

export async function getRobuxToUsdRate(): Promise<number> {
  const settings = await getBudgetSettingsMap();
  return robuxToUsdRate(settings["robux_to_usd"]);
}

export type WizardProjectRow = {
  id: string;
  name: string;
  status: string;
  isOverhead: boolean;
  remainingBudget: number | null;
  openCommitmentCount?: number;
};

/** Hire-eligible projects: active games/overhead, plus released projects that still have available budget. */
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
        inArray(projects.status, ["Active", "Released"]),
        notArchivedFilter(),
      ),
    )
    .orderBy(asc(projects.isOverhead), asc(projects.name));
  if (rows.length === 0) return [];

  const projectIds = rows.map((r) => r.id);
  const [paidRows, detailedRows] = await Promise.all([
    db
      .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(
        and(
          inArray(commitments.projectId, projectIds),
          eq(payments.status, "Recorded"),
        ),
      )
      .groupBy(commitments.projectId),
    db
      .select({
        projectId: commitments.projectId,
        detailed: sql<string>`coalesce(sum(${remainingCommitmentSql})::numeric, 0)`,
      })
      .from(commitments)
      .where(and(inArray(commitments.projectId, projectIds), notInArray(commitments.status, ["PAID", "CANCELLED"])))
      .groupBy(commitments.projectId),
  ]);

  const paidMap = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const detailedMap = Object.fromEntries(detailedRows.map((r) => [r.projectId, toNumber(r.detailed)]));
  const advertising = await getAdvertisingGameFinancials(db);

  return rows
    .map((r) => {
      const budget = toNumber(r.budget);
      const ad = advertising[r.id];
      const remainingBudget = budget - (paidMap[r.id] ?? 0) - (detailedMap[r.id] ?? 0) - (ad?.adPaidUsd ?? 0) - (ad?.adApprovedUsd ?? 0) - (ad?.adPlannedUsd ?? 0);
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
      commitmentAmount: sql<string>`${amountToUsdSql(sql`${commitments.amount}`, sql`${commitments.currency}`)}`,
      paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
    })
    .from(projects)
    .innerJoin(commitments, eq(commitments.projectId, projects.id))
    .leftJoin(
      payments,
      and(eq(payments.commitmentId, commitments.id), eq(payments.status, "Recorded")),
    )
    .where(and(eq(projects.owningStudioId, studio.id), eq(commitments.status, "APPROVED")))
    .groupBy(projects.id, projects.name, projects.status, projects.isOverhead, commitments.id, commitments.amount)
    .orderBy(asc(projects.isOverhead), asc(projects.name));

  const byProject = new Map<string, WizardProjectRow>();
  for (const r of rows) {
    const remaining = toNumber(r.commitmentAmount) - toNumber(r.paid);
    if (remaining <= 0) continue;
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
  amountNative: number;
  currency: string;
  paid: number;
  remainingNative: number;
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
      .where(and(inArray(payments.commitmentId, ids), eq(payments.status, "Recorded")))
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
        amountNative: amount,
        currency: r.currency ?? "USD",
        paid,
        remainingNative: Math.max(amount - paid, 0),
        status: r.status,
        dueDate: r.dueDate,
      };
    })
    .filter((r) => r.remainingNative > 0.005);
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
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(and(inArray(commitments.projectId, allProjectIds), eq(payments.status, "Recorded")))
      .groupBy(commitments.projectId);
    for (const r of paidRows) paidMap[r.projectId] = toNumber(r.paid);

    const detailedRows = await db
      .select({
        projectId: commitments.projectId,
        detailed: sql<string>`coalesce(sum(${remainingCommitmentSql})::numeric, 0)`,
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
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(and(inArray(commitments.projectId, projectIds), eq(payments.status, "Recorded")))
      .groupBy(commitments.projectId);
    for (const r of paidRows) paidMap[r.projectId] = toNumber(r.paid);

    const detailedRows = await db
      .select({
        projectId: commitments.projectId,
        detailed: sql<string>`coalesce(sum(${remainingCommitmentSql})::numeric, 0)`,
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

  const advertising = await getAdvertisingGameFinancials(db);
  const projectsOut: StudioProjectDetail[] = projectRows.map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    budget: toNumber(p.budget),
    paid: (paidMap[p.id] ?? 0) + (advertising[p.id]?.adPaidUsd ?? 0),
    detailed: (detailedMap[p.id] ?? 0) + (advertising[p.id]?.adApprovedUsd ?? 0) + (advertising[p.id]?.adPlannedUsd ?? 0),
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
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(
        and(
          sql`${payments.method} is not null`,
          eq(payments.status, "Recorded"),
        ),
      )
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

export type DiscordBudgetProjectRow = {
  id: string;
  name: string;
  status: string;
  isOverhead: boolean;
  createdAt: Date;
  studioSlug: string;
  studioName: string;
  targetDeadline: string | null;
  budget: number;
  paid: number;
  openCommitments: number;
  pendingPayments: number;
  remaining: number;
};

export async function getDiscordBudgetProjects(): Promise<DiscordBudgetProjectRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      isOverhead: projects.isOverhead,
      createdAt: projects.createdAt,
      targetDeadline: projects.targetDeadline,
      budget: projects.projectBudgetAmount,
      studioSlug: studios.slug,
      studioName: studios.name,
    })
    .from(projects)
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(sql`true`)
    .orderBy(asc(studios.slug), asc(projects.name));

  const projectIds = rows.map((row) => row.id);
  if (projectIds.length === 0) return [];

  const [paidRows, activeCommitmentRows, pendingRows] = await Promise.all([
    db
      .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(
        and(
          inArray(commitments.projectId, projectIds),
          eq(payments.status, "Recorded"),
        ),
      )
      .groupBy(commitments.projectId),
    db
      .select({
        id: commitments.id,
        projectId: commitments.projectId,
        amount: sql<string>`${amountToUsdSql(sql`${commitments.amount}`, sql`${commitments.currency}`)}`,
      })
      .from(commitments)
      .where(and(inArray(commitments.projectId, projectIds), inArray(commitments.status, ["APPROVED", "PLANNED"]))),
    db
      .select({
        projectId: commitments.projectId,
        pending: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
      .from(payments)
      .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
      .where(and(inArray(commitments.projectId, projectIds), eq(payments.status, "Pending")))
      .groupBy(commitments.projectId),
  ]);

  const activeCommitmentIds = activeCommitmentRows.map((row) => row.id);
  const paidByCommitmentRows =
    activeCommitmentIds.length > 0
      ? await db
          .select({
            commitmentId: payments.commitmentId,
            paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
          })
          .from(payments)
          .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
          .where(and(inArray(payments.commitmentId, activeCommitmentIds), eq(payments.status, "Recorded")))
          .groupBy(payments.commitmentId)
      : [];

  const paidMap = Object.fromEntries(paidRows.map((row) => [row.projectId, toNumber(row.paid)]));
  const paidByCommitmentMap = Object.fromEntries(
    paidByCommitmentRows.map((row) => [row.commitmentId, toNumber(row.paid)]),
  );
  const openMap: Record<string, number> = {};
  for (const row of activeCommitmentRows) {
    const remaining = Math.max(toNumber(row.amount) - (paidByCommitmentMap[row.id] ?? 0), 0);
    if (remaining <= 0) continue;
    openMap[row.projectId] = (openMap[row.projectId] ?? 0) + remaining;
  }
  const pendingMap = Object.fromEntries(pendingRows.map((row) => [row.projectId, toNumber(row.pending)]));
  const advertising = await getAdvertisingGameFinancials(db);

  return rows.map((row) => {
    const budget = toNumber(row.budget);
    const paid = paidMap[row.id] ?? 0;
    const openCommitments = openMap[row.id] ?? 0;
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      isOverhead: Boolean(row.isOverhead),
      createdAt: row.createdAt,
      studioSlug: row.studioSlug,
      studioName: row.studioName,
      targetDeadline: row.targetDeadline,
      budget,
      paid,
      openCommitments,
      pendingPayments: pendingMap[row.id] ?? 0,
      remaining: budget - paid - openCommitments - (advertising[row.id]?.adPaidUsd ?? 0) - (advertising[row.id]?.adApprovedUsd ?? 0) - (advertising[row.id]?.adPlannedUsd ?? 0),
    };
  });
}

export type DiscordProjectCommitmentRow = {
  id: string;
  publicCode: string | null;
  personLabel: string;
  filledOpenRoleName: string | null;
  amount: number;
  currency: string;
  status: string;
  dueDate: string | null;
  notes: string | null;
  agreementNeedsReview: boolean;
  paid: number;
  pending: number;
  remaining: number;
};

export type DiscordProjectPanel = {
  project: DiscordBudgetProjectRow;
  commitments: DiscordProjectCommitmentRow[];
};

export async function getDiscordProjectPanel(projectId: string): Promise<DiscordProjectPanel | null> {
  const projectsList = await getDiscordBudgetProjects();
  const project = projectsList.find((row) => row.id === projectId);
  if (!project) return null;

  const db = getDb();
  const commitmentRows = await db
    .select({
      id: commitments.id,
      publicCode: commitments.publicCode,
      personLabel: commitments.personLabel,
      filledOpenRoleName: openRoles.role,
      amount: commitments.amount,
      currency: commitments.currency,
      status: commitments.status,
      dueDate: commitments.dueDate,
      notes: commitments.notes,
      agreementNeedsReview: commitments.agreementNeedsReview,
    })
    .from(commitments)
    .leftJoin(openRoles, eq(openRoles.filledByCommitmentId, commitments.id))
    .where(eq(commitments.projectId, projectId))
    .orderBy(asc(commitments.dueDate), asc(commitments.createdAt));

  if (commitmentRows.length === 0) return { project, commitments: [] };

  const commitmentIds = commitmentRows.map((row) => row.id);
  const paymentRows = await db
    .select({
      commitmentId: payments.commitmentId,
      status: payments.status,
      total: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
    })
    .from(payments)
    .where(and(inArray(payments.commitmentId, commitmentIds), inArray(payments.status, ["Recorded", "Pending"])))
    .groupBy(payments.commitmentId, payments.status);

  const paidMap = new Map<string, number>();
  const pendingMap = new Map<string, number>();
  for (const row of paymentRows) {
    if (row.status === "Recorded") paidMap.set(row.commitmentId, toNumber(row.total));
    if (row.status === "Pending") pendingMap.set(row.commitmentId, toNumber(row.total));
  }

  return {
    project,
    commitments: commitmentRows.map((row) => {
      const amount = toNumber(row.amount);
      const paid = paidMap.get(row.id) ?? 0;
      const pending = pendingMap.get(row.id) ?? 0;
      return {
        id: row.id,
        publicCode: row.publicCode,
        personLabel: row.personLabel,
        filledOpenRoleName: row.filledOpenRoleName,
        amount,
        currency: row.currency ?? "USD",
        status: row.status,
        dueDate: row.dueDate,
        notes: row.notes,
        agreementNeedsReview: row.agreementNeedsReview,
        paid,
        pending,
        remaining: Math.max(amount - paid, 0),
      };
    }),
  };
}

export type DiscordPendingPaymentRow = {
  currency: string;
  id: string;
  projectId: string;
  projectName: string;
  studioName: string;
  commitmentId: string;
  commitmentStatus: string;
  publicCode: string | null;
  personLabel: string;
  amount: number;
  status: string;
  paidAt: Date;
  method: string | null;
  reference: string | null;
  notes: string | null;
};

export type DiscordCommitmentListRow = {
  id: string;
  publicCode: string | null;
  projectId: string;
  projectName: string;
  studioName: string;
  personLabel: string;
  filledOpenRoleName: string | null;
  amount: number;
  currency: string;
  status: string;
  dueDate: string | null;
  notes: string | null;
  agreementNeedsReview: boolean;
  paid: number;
  pending: number;
  remaining: number;
  createdAt: Date;
};

export async function getDiscordCommitments(opts?: {
  status?: string;
  search?: string;
  projectId?: string;
  limit?: number;
}): Promise<DiscordCommitmentListRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: commitments.id,
      publicCode: commitments.publicCode,
      projectId: projects.id,
      projectName: projects.name,
      studioName: studios.name,
      personLabel: commitments.personLabel,
      filledOpenRoleName: openRoles.role,
      amount: commitments.amount,
      currency: commitments.currency,
      status: commitments.status,
      dueDate: commitments.dueDate,
      notes: commitments.notes,
      agreementNeedsReview: commitments.agreementNeedsReview,
      createdAt: commitments.createdAt,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .leftJoin(openRoles, eq(openRoles.filledByCommitmentId, commitments.id))
    .where(sql`true`)
    .orderBy(asc(commitments.dueDate), asc(commitments.createdAt));

  const commitmentIds = rows.map((row) => row.id);
  const paymentRows =
    commitmentIds.length > 0
      ? await db
          .select({
            commitmentId: payments.commitmentId,
            status: payments.status,
            total: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
          })
          .from(payments)
          .where(and(inArray(payments.commitmentId, commitmentIds), inArray(payments.status, ["Recorded", "Pending"])))
          .groupBy(payments.commitmentId, payments.status)
      : [];

  const paidMap = new Map<string, number>();
  const pendingMap = new Map<string, number>();
  for (const row of paymentRows) {
    if (row.status === "Recorded") paidMap.set(row.commitmentId, toNumber(row.total));
    if (row.status === "Pending") pendingMap.set(row.commitmentId, toNumber(row.total));
  }

  const statusFilter = (opts?.status ?? "").trim().toUpperCase();
  const search = (opts?.search ?? "").trim().toLowerCase();
  const projectId = (opts?.projectId ?? "").trim();
  const limit = opts?.limit ?? 100;

  return rows
    .map((row) => {
      const amount = toNumber(row.amount);
      const paid = paidMap.get(row.id) ?? 0;
      const pending = pendingMap.get(row.id) ?? 0;
      return {
        ...row,
        amount,
        currency: row.currency ?? "USD",
        paid,
        pending,
        remaining: Math.max(amount - paid, 0),
      };
    })
    .filter((row) => {
      if (projectId && row.projectId !== projectId) return false;
      if (statusFilter === "PENDING" && row.pending <= 0) return false;
      if (statusFilter === "NEEDS_REVIEW" && !row.agreementNeedsReview) return false;
      if (statusFilter && statusFilter !== "NEEDS_REVIEW" && statusFilter !== "PENDING" && row.status !== statusFilter) return false;
      if (!search) return true;
      return [row.publicCode, row.projectName, row.personLabel, row.status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
    })
    .slice(0, limit);
}

export async function getPendingPaymentsForDiscord(): Promise<DiscordPendingPaymentRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: payments.id,
      projectId: projects.id,
      projectName: projects.name,
      studioName: studios.name,
      commitmentId: commitments.id,
      commitmentStatus: commitments.status,
      publicCode: commitments.publicCode,
      personLabel: commitments.personLabel,
      amount: payments.amount,
      currency: commitments.currency,
      status: payments.status,
      paidAt: payments.paidAt,
      method: payments.method,
      reference: payments.reference,
      notes: payments.notes,
    })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(eq(payments.status, "Pending"))
    .orderBy(desc(payments.paidAt));

  return rows.map((row) => ({
    ...row,
    amount: toNumber(row.amount),
  }));
}

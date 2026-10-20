import {getOverheadDashboardData} from "./overhead";
import {upcomingOverheadBills} from "../overhead-bills";
import {robuxToUsdRate} from "../currency";
import {needsAgreementReview} from "../agreement-review";
import {buildFlowBreakdown,type FlowBreakdown} from "../flow-breakdown";
import { paymentAmountUsdSql, amountToUsdSql } from "@/lib/budget/currency-sql";
import { cents } from "@/lib/budget/money";
import { parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";
import { remainingReservations } from "@/lib/budget/reservations";
import { remainingCommitmentSql } from "@/lib/budget/remaining-sql";
import { getFinancialLines, summarizeLines } from "@/lib/budget/financial-lines";
import { and, eq, gte, inArray, lte, ne, notInArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { getDb, type Db } from "@/db";
import { advertisingBudgets, advertisingCommitmentAttributions, commitments, payments, projects, studios } from "@/db/schema";
import { getAdvertisingGameFinancials, getStudioReportedAdvertisingCosts } from "./advertising";
import { isAgreementReviewablePersonLabel } from "@/lib/commitment-person-slot";
import { PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY } from "@/lib/budget/coffee-gmg-fund";
import { toNumber } from "@/lib/budget/numbers";
import { advertisingExpenseProjectFilter, gmgPaymentProjectFilter, notArchivedFilter } from "@/lib/budget/query-helpers";
import { getBudgetSettingsMap } from "@/lib/budget/queries/reference";
import {studioToday,calendarDaysAfter} from "../finance-dates";

export type GmgKpis = {
  scheduledOverhead:number;
  remainingGameReservations: number;
  flowBreakdown: FlowBreakdown;
  approvedUnpaid: number;
  plannedUnpaid: number;
  overpaid: number;
  excessPayments: Array<{id:string;projectId:string;projectName:string;person:string;agreed:number;paid:number;excess:number}>;
  categories: Array<{label:string;paid:number;approved:number;planned:number;total:number}>;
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

async function getStudioBySlug(slug: string, db: Db = getDb()) {
  const [row] = await db.select({ id: studios.id, budgetPolicy: studios.budgetPolicy, overallCapAmount: studios.overallCapAmount }).from(studios).where(eq(studios.slug, slug)).limit(1);
  return row ?? null;
}

export async function getGmgKpis(db: Db = getDb()): Promise<GmgKpis | null> {
  const gmg = await getStudioBySlug("gmg", db);
  if (!gmg || gmg.budgetPolicy !== "hard_cap") {
    return null;
  }
  const cap = toNumber(gmg.overallCapAmount);
  const settings = await getBudgetSettingsMap(db);
  const coffeeAccount = (settings[PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY] ?? "").trim();
  const coffeePaidSourceConfigured = coffeeAccount.length > 0;

  let coffeePaidTotal = "0";
  if (coffeePaidSourceConfigured) {
    const [row] = await db
      .select({
        coffeePaid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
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
      ),
    );

  const lines = (await getFinancialLines(db)).filter(line => line.studio_slug === 'gmg');
  const adProjects = new Set((await db.select({ id: advertisingBudgets.expenseProjectId }).from(advertisingBudgets)).map(row => row.id));
  const gameLines = lines.filter(line => (!line.is_overhead || adProjects.has(line.project_id)) && line.counts_against_studio_cap);
  const totals = summarizeLines(gameLines);
  const categories = [
    {label:'Game work', ...summarizeLines(lines.filter(line => !line.is_overhead && !adProjects.has(line.project_id)))},
    {label:'Marketing', ...summarizeLines(lines.filter(line => adProjects.has(line.project_id)))},
    {label:'Overhead', ...summarizeLines(lines.filter(line => line.is_overhead && !adProjects.has(line.project_id)))},
  ];
  const allocationProjects = await db.select({id: projects.id, name:projects.name, budget: projects.projectBudgetAmount})
    .from(projects).where(and(eq(projects.owningStudioId, gmg.id),
      eq(projects.countsAgainstStudioCap, true), eq(projects.isOverhead, false),
      ne(projects.budgetRule, "paid_only"), ne(projects.status, "Cancelled")));
  const advertising = await getAdvertisingGameFinancials(db);
  const allocations = allocationProjects.map(project => {
    const own = summarizeLines(gameLines.filter(line => line.project_id === project.id)), ad = advertising[project.id];
    return { id:project.id,name:project.name,budget: toNumber(project.budget), paid: own.paid + (ad?.adPaidUsd ?? 0), approved: own.approved + (ad?.adApprovedUsd ?? 0), planned: own.planned + (ad?.adPlannedUsd ?? 0) };
  });
  const overheadData=await getOverheadDashboardData(db),scheduledRows=upcomingOverheadBills(overheadData,new Set(overheadData.projects.filter(p=>p.studioId===gmg.id).map(p=>p.id)),robuxToUsdRate(settings.robux_to_usd));
  const scheduledOverhead=scheduledRows.reduce((n,r)=>n+cents(r.amount),0)/100;
  const remainingGameReservations=remainingReservations(allocations),flowBreakdown=buildFlowBreakdown(lines,allocations);flowBreakdown.bills.push(...scheduledRows);
  // Project charts follow recorded advertising attribution; editing still targets the original expense ledger.
  const adAttributions=await db.select({id:advertisingCommitmentAttributions.commitmentId,projectId:projects.id,project:projects.name}).from(advertisingCommitmentAttributions).innerJoin(projects,eq(projects.id,advertisingCommitmentAttributions.gameProjectId)).where(eq(projects.owningStudioId,gmg.id));
  const targets=new Map(adAttributions.map(row=>[row.id,row]));
  for(const row of [...flowBreakdown.paid??[],...flowBreakdown.bills,...flowBreakdown.reserved]){if(row.projectId&&adProjects.has(row.projectId))row.costType='advertising';const target=targets.get(row.id);if(target){row.attributedProjectId=target.projectId;row.attributedProject=target.project;}}
  flowBreakdown.reportedAds=await getStudioReportedAdvertisingCosts(gmg.id,db);
  const excessPayments = lines.filter(line => cents(line.paid) > cents(line.amount)).map(line => ({
    id:line.id,projectId:line.project_id,projectName:line.project_name,
    person:parseCommitmentPersonSlot(line.label).displayPrimary,
    agreed:cents(line.amount)/100,paid:cents(line.paid)/100,excess:(cents(line.paid)-cents(line.amount))/100,
  }));
  const paid = totals.paid;
  const coffeePaid = toNumber(coffeePaidTotal);
  const alloc = toNumber(allocTotal);
  const detailed = totals.total;
  const unallocated = cap - alloc;

  return {
    cap,
    scheduledOverhead,remainingGameReservations,flowBreakdown,
    approvedUnpaid: totals.approved, plannedUnpaid: totals.planned, overpaid: excessPayments.reduce((sum,row)=>sum+cents(row.excess),0)/100, excessPayments, categories,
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
  studioSlug?:string;
  studioName?:string;
};

export async function getDueSoon(days: number, includeOverdue = false): Promise<DueObligation[]> {
  const db = getDb();
  const startStr=studioToday(),endStr=calendarDaysAfter(startStr,days);

  const rows = await db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      personLabel: commitments.personLabel,
      amount: sql<string>`${amountToUsdSql(sql`${commitments.amount}`, sql`${commitments.currency}`)}`,
      studioSlug:studios.slug,
      studioName:studios.name,
      publicCode: commitments.publicCode,
      dueDate: commitments.dueDate,
      agreementNeedsReview: commitments.agreementNeedsReview,
      commitmentId: commitments.id,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios,eq(projects.owningStudioId,studios.id))
    .where(
      and(
        eq(commitments.status, "APPROVED"),
        sql`${commitments.dueDate} is not null`,
        includeOverdue ? undefined : gte(commitments.dueDate, startStr),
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
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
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
      agreementNeedsReview: needsAgreementReview({agreementNeedsReview:r.agreementNeedsReview,status:"APPROVED",amount:r.amount,paid}),
      studioSlug:r.studioSlug,
      studioName:r.studioName,
    });
  }
  return results;
}

export async function getAgreementNeedsReview(db:Db=getDb()) {
  const rows = await db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      projectIsOverhead: projects.isOverhead,
      status:commitments.status,amount:commitments.amount,agreementNeedsReview:commitments.agreementNeedsReview,
      paid:sql<string>`coalesce((select sum(p.amount) from payments p where p.commitment_id=${commitments.id} and p.status='Recorded'),0)::text`,
      personLabel: commitments.personLabel,
      publicCode: commitments.publicCode,
      studioSlug:studios.slug,
      studioName:studios.name,
      dueDate:commitments.dueDate,
      id: commitments.id,
    })
    .from(commitments)
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios,eq(projects.owningStudioId,studios.id))
    .where(and(eq(commitments.agreementNeedsReview, true), notArchivedFilter()))
    .orderBy(projects.name);
  return rows.filter((row) => isAgreementReviewablePersonLabel(row.personLabel)&&needsAgreementReview(row));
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
  reportedAdsUsd?:number|null;
  budgetedAdsUsd?:number;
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
    .where(whereCond)
    .orderBy(studios.slug, projects.name);

  const projectIds = prows.map((p) => p.id);
  if (projectIds.length === 0) return [];

  const paidRows = await db
    .select({
        projectId: commitments.projectId,
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .where(
      and(inArray(commitments.projectId, projectIds), eq(payments.status, "Recorded")),
    )
    .groupBy(commitments.projectId);

  const detailedRows = await db
    .select({
      projectId: commitments.projectId,
      detailed: sql<string>`coalesce(sum(${remainingCommitmentSql})::numeric, 0)`,
    })
    .from(commitments)
    .where(and(inArray(commitments.projectId, projectIds), notInArray(commitments.status, ["PAID", "CANCELLED"])))
    .groupBy(commitments.projectId);

  const paidMap = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const detailedMap = Object.fromEntries(detailedRows.map((r) => [r.projectId, toNumber(r.detailed)]));
  const advertising = await getAdvertisingGameFinancials(db);

  return prows.map((p) => {
    const budget = toNumber(p.budget);
    const paidN = (paidMap[p.id] ?? 0) + (advertising[p.id]?.adPaidUsd ?? 0);
    const detailedN = (detailedMap[p.id] ?? 0) + (advertising[p.id]?.adApprovedUsd ?? 0) + (advertising[p.id]?.adPlannedUsd ?? 0);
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
      reportedAdsUsd:advertising[p.id]?.hasUsdReport?advertising[p.id].adReportedUsd:null,
      budgetedAdsUsd:(advertising[p.id]?.adPaidUsd??0)+(advertising[p.id]?.adApprovedUsd??0)+(advertising[p.id]?.adPlannedUsd??0),
    };
  });
}

export async function getProjectBudgetPressure(): Promise<ProjectPressure[]> {
  return computeProjectPressure(eq(projects.isOverhead, false));
}

export async function getOverheadBudgetPressure(): Promise<ProjectPressure[]> {
  return computeProjectPressure(and(eq(projects.isOverhead, true), sql`not (${advertisingExpenseProjectFilter()})`)!);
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
  reportedAdsUsd?:number|null;
  budgetedAdsUsd?:number;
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
        paid: sql<string>`coalesce(sum(${paymentAmountUsdSql})::numeric, 0)`,
      })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .where(and(inArray(commitments.projectId, projectIds), eq(payments.status, "Recorded")))
    .groupBy(commitments.projectId);

  const detailedRows = await db
    .select({
      projectId: commitments.projectId,
      detailed: sql<string>`coalesce(sum(${remainingCommitmentSql})::numeric, 0)`,
    })
    .from(commitments)
    .where(and(inArray(commitments.projectId, projectIds), inArray(commitments.status, ["APPROVED", "PLANNED"])))
    .groupBy(commitments.projectId);

  const paidMap = Object.fromEntries(paidRows.map((r) => [r.projectId, toNumber(r.paid)]));
  const detailedMap = Object.fromEntries(detailedRows.map((r) => [r.projectId, toNumber(r.detailed)]));
  const advertising = await getAdvertisingGameFinancials(db);

  return prows.map((p) => ({
    id: p.id,
    studioSlug: p.studioSlug,
    projectName: p.projectName,
    status: p.status,
    budget: toNumber(p.budget),
    paid: (paidMap[p.id] ?? 0) + (advertising[p.id]?.adPaidUsd ?? 0),
    detailed: (detailedMap[p.id] ?? 0) + (advertising[p.id]?.adApprovedUsd ?? 0) + (advertising[p.id]?.adPlannedUsd ?? 0),
    capReserve: toNumber(p.capReserve),
    budgetRule: p.budgetRule,
    reportedAdsUsd:advertising[p.id]?.hasUsdReport?advertising[p.id].adReportedUsd:null,
    budgetedAdsUsd:(advertising[p.id]?.adPaidUsd??0)+(advertising[p.id]?.adApprovedUsd??0)+(advertising[p.id]?.adPlannedUsd??0),
  }));
}

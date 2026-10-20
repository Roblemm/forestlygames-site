import { and, asc, eq, gte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, type Db } from "@/db";
import { advertisingBudgets, advertisingCommitmentAttributions, advertisingGameMappings, commitments, financeReconciliationBaselines, paymentFundingDetails, payments, projects, reportedAdSpend, studios } from "@/db/schema";
import { amountToUsdSql } from "../currency-sql";
import { lineBalance } from "../money";
import { adReportView, normalizeAdSpendRows, requiredAdText, SOURCE_VARIANCE_NOTE, type AdvertisingDashboardData, type AdvertisingGameCost, type PaymentPaidBy, type ReportedAdSpendInput } from "../advertising";
import type { AdvertisingExpense, AdvertisingGameFinancials } from "../advertising";

export async function getAdvertisingFinancialLedger(db: Db = getDb()): Promise<AdvertisingExpense[]> {
  const game = alias(projects, "advertising_original_game");
  const paid = sql`coalesce((select sum(pay.amount) from payments pay where pay.commitment_id=${commitments.id} and pay.status='Recorded'),0)`;
  const rows = await db.select({ commitmentId: commitments.id, expenseProjectId: projects.id,
    gameProjectId: advertisingCommitmentAttributions.gameProjectId, gameProjectName: game.name,
    studioName: studios.name, label: commitments.personLabel, currency: commitments.currency, amount: commitments.amount, status: commitments.status,
    paid: sql<string>`${paid}::text`, amountUsd: sql<string>`(${amountToUsdSql(sql`${commitments.amount}`, sql`${commitments.currency}`)})::text`, paidUsd: sql<string>`(${amountToUsdSql(paid, sql`${commitments.currency}`)})::text`, evidence: advertisingCommitmentAttributions.evidence,
  }).from(commitments).innerJoin(projects, eq(projects.id, commitments.projectId)).innerJoin(studios, eq(studios.id, projects.owningStudioId))
    .innerJoin(advertisingBudgets, eq(advertisingBudgets.expenseProjectId, projects.id))
    .leftJoin(advertisingCommitmentAttributions, eq(advertisingCommitmentAttributions.commitmentId, commitments.id))
    .leftJoin(game, eq(game.id, advertisingCommitmentAttributions.gameProjectId)).orderBy(studios.name, commitments.personLabel);
  return rows.map(row => { const native = lineBalance(row.amount, row.paid, row.status), usd = lineBalance(row.amountUsd, row.paidUsd, row.status); return { ...row, paidUsd: Number(row.paidUsd), approved: native.approved / 100, planned: native.planned / 100, approvedUsd: usd.approved / 100, plannedUsd: usd.planned / 100 }; });
}

/** Attribution restores original game allocation consumption; report-only costs never enter it. */
export async function getAdvertisingGameFinancials(db: Db = getDb()): Promise<Record<string, AdvertisingGameFinancials>> {
  const [expenses, reports] = await Promise.all([getAdvertisingFinancialLedger(db), groupedCosts(db)]);
  const result: Record<string, AdvertisingGameFinancials> = {};
  const entry = (id: string) => result[id] ??= { adPaidUsd: 0, adApprovedUsd: 0, adPlannedUsd: 0, adReportedUsd: 0, adUntrackedUsd: 0, adRecordedNativeUsd: 0 };
  for (const row of expenses) if (row.gameProjectId) { const value = entry(row.gameProjectId); value.adPaidUsd += row.paidUsd; value.adApprovedUsd += row.approvedUsd; value.adPlannedUsd += row.plannedUsd; if (row.currency.trim().toUpperCase() === "USD") value.adRecordedNativeUsd += Number(row.paid); }
  for (const row of reports) if (row.projectId && row.reportView === "Default" && row.currency === "USD") { const value=entry(row.projectId);value.adReportedUsd += Number(row.amount);value.hasUsdReport=true; }
  for (const value of Object.values(result)) value.adUntrackedUsd = Math.max(value.adReportedUsd - value.adRecordedNativeUsd, 0);
  return result;
}

/** Caller must enforce owner access for account-wide reads and mutations. Never feeds financial aggregates. */
export async function importReportedAdSpendRows(input: {
  rows: ReportedAdSpendInput[]; sourceAccountId: string; reportView: string; sourceFilename: string; actorLabel: string;
}, db: Db = getDb()) {
  const sourceAccountId = requiredAdText(input.sourceAccountId, "source account ID", 100);
  const reportView = adReportView(input.reportView);
  const sourceFilename = requiredAdText(input.sourceFilename, "source filename", 500);
  const actorLabel = requiredAdText(input.actorLabel, "actor", 250);
  const rows = normalizeAdSpendRows(input.rows);
  let changed = 0;
  for (let start = 0; start < rows.length; start += 200) {
    const result = await db.insert(reportedAdSpend).values(rows.slice(start, start + 200).map(row => ({
      ...row, sourceAccountId, reportView, sourceFilename, importedBy: actorLabel,
    }))).onConflictDoUpdate({
      target: [reportedAdSpend.sourceAccountId, reportedAdSpend.campaignId, reportedAdSpend.reportDate, reportedAdSpend.currency, reportedAdSpend.reportView],
      set: {
        amount: sql`excluded.amount`, universeId: sql`excluded.universe_id`, campaignName: sql`excluded.campaign_name`,
        sourceFilename: sql`excluded.source_filename`, importedBy: actorLabel,
        updatedAt: sql`now()`, revision: sql`${reportedAdSpend.revision}+1`,
      },
      setWhere: sql`(${reportedAdSpend.amount},${reportedAdSpend.universeId},${reportedAdSpend.campaignName}) IS DISTINCT FROM (excluded.amount,excluded.universe_id,excluded.campaign_name)`,
    }).returning({ id: reportedAdSpend.id });
    changed += result.length;
  }
  return { processed: rows.length, changed, unchanged: rows.length - changed };
}

export async function setAdvertisingGameMapping(input: {
  sourceAccountId: string; universeId: string; label: string;
  studioId: string | null; projectId: string | null; actorLabel: string;
}, db: Db = getDb()) {
  const sourceAccountId = requiredAdText(input.sourceAccountId, "source account ID", 100);
  const universeId = requiredAdText(input.universeId, "universe ID", 30);
  if (!/^\d+$/.test(universeId)) throw new Error("Invalid universe ID.");
  const label = requiredAdText(input.label, "game label", 500);
  const updatedBy = requiredAdText(input.actorLabel, "actor");
  if (input.studioId) {
    const [studio] = await db.select({ id: studios.id }).from(studios).where(eq(studios.id, input.studioId));
    if (!studio) throw new Error("Studio no longer exists.");
  }
  if (input.projectId) {
    const [project] = await db.select({ studioId: projects.owningStudioId }).from(projects).where(eq(projects.id, input.projectId));
    if (!project || !input.studioId || project.studioId !== input.studioId) throw new Error("Advertising project and studio must match.");
  }
  await db.insert(advertisingGameMappings).values({ sourceAccountId, universeId, label, studioId: input.studioId, projectId: input.projectId, updatedBy })
    .onConflictDoUpdate({ target: [advertisingGameMappings.sourceAccountId, advertisingGameMappings.universeId], set: { label, studioId: input.studioId, projectId: input.projectId, updatedBy, updatedAt: sql`now()` } });
}

function nullableText(value: string | null, max = 4000) {
  if (value == null || value.trim() === "") return null;
  if (value.length > max) throw new Error("Funding detail is too long.");
  return value.trim();
}
export async function savePaymentFundingDetails(input: {
  paymentId: string; paidBy: PaymentPaidBy; accountLabel: string | null;
  evidence: string | null; notes: string | null; expectedUpdatedAt: string | null; actorLabel: string;
}, db: Db = getDb()) {
  if (!["business", "coffee", "loddy", "other", "unknown"].includes(input.paidBy)) throw new Error("Invalid payer.");
  const [payment] = await db.select({ id: payments.id }).from(payments).where(and(eq(payments.id, input.paymentId), eq(payments.status, "Recorded")));
  if (!payment) throw new Error("Only existing recorded payments can have funding evidence.");
  const values = { paidBy: input.paidBy, accountLabel: nullableText(input.accountLabel, 250), evidence: nullableText(input.evidence), notes: nullableText(input.notes), updatedBy: requiredAdText(input.actorLabel, "actor") };
  if (input.paidBy !== "unknown" && !values.evidence) throw new Error("Add evidence before identifying who paid.");
  let result: Array<{ updatedAt: Date }>;
  if (input.expectedUpdatedAt == null) {
    result = await db.insert(paymentFundingDetails).values({ paymentId: input.paymentId, ...values, updatedAt: sql`date_trunc('milliseconds',clock_timestamp())` }).onConflictDoNothing().returning({ updatedAt: paymentFundingDetails.updatedAt });
  } else {
    if (!Number.isFinite(Date.parse(input.expectedUpdatedAt))) throw new Error("Invalid funding version.");
    result = await db.update(paymentFundingDetails).set({ ...values, updatedAt: sql`greatest(date_trunc('milliseconds',clock_timestamp()),${paymentFundingDetails.updatedAt}+interval '1 millisecond')` })
      .where(and(eq(paymentFundingDetails.paymentId, input.paymentId), sql`${paymentFundingDetails.updatedAt} = ${input.expectedUpdatedAt}::timestamptz`))
      .returning({ updatedAt: paymentFundingDetails.updatedAt });
  }
  if (result.length !== 1) throw new Error("Funding details changed. Refresh before saving again.");
  return { updatedAt: result[0].updatedAt.toISOString() };
}

async function groupedCosts(db: Db, projectId?: string, studioId?: string): Promise<AdvertisingGameCost[]> {
  const m = advertisingGameMappings, c = reportedAdSpend, b = financeReconciliationBaselines;
  const rows = await db.select({
    sourceAccountId: c.sourceAccountId, universeId: c.universeId,
    label: sql<string>`coalesce(${m.label},'Unmapped game ' || ${c.universeId})`,
    projectId: m.projectId, projectName: projects.name, studioId: m.studioId, studioName: studios.name,
    currency: c.currency, reportView: c.reportView,
    amount: sql<string>`sum(${c.amount})::text`,
    firstReportDate: sql<string>`min(${c.reportDate})::text`,
    lastReportDate: sql<string>`max(${c.reportDate})::text`,
    historicalAmount: sql<string | null>`CASE WHEN ${b.key} IS NULL THEN NULL ELSE coalesce(sum(${c.amount}) FILTER(WHERE ${c.reportDate}<${b.cutoffAt}),0)::text END`,
    sinceResetAmount: sql<string | null>`CASE WHEN ${b.key} IS NULL THEN NULL ELSE coalesce(sum(${c.amount}) FILTER(WHERE ${c.reportDate}>=${b.cutoffAt}),0)::text END`,
  }).from(c).leftJoin(m, and(eq(m.sourceAccountId, c.sourceAccountId), eq(m.universeId, c.universeId)))
    .leftJoin(projects, eq(m.projectId, projects.id)).leftJoin(studios, eq(m.studioId, studios.id))
    .leftJoin(b, eq(b.key, "coffee-gmg"))
    .where(projectId ? eq(m.projectId, projectId) : studioId ? eq(m.studioId, studioId) : undefined)
    .groupBy(c.sourceAccountId, c.universeId, m.label, m.projectId, projects.name, m.studioId, studios.name, c.currency, c.reportView, b.key, b.cutoffAt)
    .orderBy(asc(m.label), asc(c.universeId), asc(c.reportView), asc(c.currency));
  return rows.map(row => ({ ...row, currency: row.currency as AdvertisingGameCost["currency"], reportView: adReportView(row.reportView), fundingLabel: "Unknown" }));
}

/** The project page checks project access before invoking this scoped query. */
export async function getProjectReportedAdvertisingCosts(projectId: string, db: Db = getDb()) {
  return groupedCosts(db, projectId);
}

/** Owner overview: include all mapped games, including inactive and report-only games. */
export async function getStudioReportedAdvertisingCosts(studioId: string, db: Db = getDb()) {
  return groupedCosts(db, undefined, studioId);
}

export async function getAdvertisingDashboardData(db: Db = getDb()): Promise<AdvertisingDashboardData> {
  const [baseline] = await db.select().from(financeReconciliationBaselines).where(eq(financeReconciliationBaselines.key, "coffee-gmg")).limit(1);
  const [budgets, games, projectRows, studioRows] = await Promise.all([
    db.select({ id: advertisingBudgets.id, studioId: advertisingBudgets.studioId, studioName: studios.name, name: advertisingBudgets.name }).from(advertisingBudgets).innerJoin(studios, eq(advertisingBudgets.studioId, studios.id)).orderBy(studios.name),
    groupedCosts(db),
    db.select({ id: projects.id, name: projects.name, studioId: projects.owningStudioId }).from(projects).orderBy(projects.name),
    db.select({ id: studios.id, name: studios.name }).from(studios).orderBy(studios.name),
  ]);
  const fundingRows = baseline ? await db.select({
    id: payments.id, projectId: projects.id, projectName: projects.name, studioName: studios.name, personLabel: commitments.personLabel,
    paidAt: payments.paidAt, amount: payments.amount, currency: commitments.currency, method: payments.method,
    paidBy: paymentFundingDetails.paidBy, accountLabel: paymentFundingDetails.accountLabel, evidence: paymentFundingDetails.evidence,
    notes: paymentFundingDetails.notes, fundingUpdatedAt: paymentFundingDetails.updatedAt,
  }).from(payments).innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .innerJoin(projects, eq(commitments.projectId, projects.id)).innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .leftJoin(paymentFundingDetails, eq(paymentFundingDetails.paymentId, payments.id))
    .where(and(eq(payments.status, "Recorded"), gte(sql`(${payments.paidAt} AT TIME ZONE 'America/Indianapolis')::date`, baseline.cutoffAt)))
    .orderBy(payments.paidAt, payments.id) : [];
  return {
    budgets, games, projects: projectRows, studios: studioRows,
    expenses: await getAdvertisingFinancialLedger(db),
    baseline: baseline ? { cutoffAt: baseline.cutoffAt, agreedPosition: baseline.agreedPosition, sourceUrl: baseline.sourceUrl, notes: baseline.notes } : null,
    postResetPayments: fundingRows.map(row => ({ ...row, paidAt: row.paidAt.toISOString(), paidBy: (row.paidBy ?? "unknown") as PaymentPaidBy, fundingUpdatedAt: row.fundingUpdatedAt?.toISOString() ?? null })),
    sourceVarianceNote: SOURCE_VARIANCE_NOTE + (baseline ? " The PartnerStudio funding-period date is also used for account-wide before/after reporting comparisons; it does not establish a funding agreement for other studios." : " No verified reporting cutoff has been stored; before/after amounts are unavailable."),
  };
}

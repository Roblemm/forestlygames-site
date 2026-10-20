import { parseAmount } from "./money";

export const AD_REPORT_VIEWS = ["Default", "AllUsers"] as const;
export type AdReportView = (typeof AD_REPORT_VIEWS)[number];
export type AdCurrency = "USD" | "Ad Credit";
export type PaymentPaidBy = "business" | "coffee" | "loddy" | "other" | "unknown";
export const SOURCE_VARIANCE_NOTE = "Account Default and individual AllUsers reports differ by $5.45 for the seven current PartnerStudio games in the October 20 review. They are separate report views; do not add them together or assume the difference is rounding. Reported ad delivery does not establish who paid.";

export type ReportedAdSpendInput = {
  campaignId: string; campaignName?: string; universeId: string;
  reportDate: string; amount: string; currency: AdCurrency;
};
export type AdvertisingGameCost = {
  sourceAccountId: string; universeId: string; label: string;
  projectId: string | null; projectName: string | null;
  studioId: string | null; studioName: string | null;
  currency: AdCurrency; amount: string; historicalAmount: string | null;
  sinceResetAmount: string | null; reportView: AdReportView; fundingLabel: string;
  firstReportDate?: string; lastReportDate?: string;
};
export type AdvertisingDashboardData = {
  budgets: Array<{id: string; studioId: string; studioName: string; name: string}>;
  baseline: {cutoffAt: string; agreedPosition: string; sourceUrl: string | null; notes: string | null} | null;
  games: AdvertisingGameCost[];
  postResetPayments: Array<{
    id: string; projectId: string; projectName: string; studioName: string; personLabel: string;
    paidAt: string; amount: string; currency: string; method: string | null;
    paidBy: PaymentPaidBy; accountLabel: string | null; evidence: string | null;
    notes: string | null; fundingUpdatedAt: string | null;
  }>;
  projects: Array<{id: string; name: string; studioId: string}>;
  studios: Array<{id: string; name: string}>;
  sourceVarianceNote: string;
  expenses: AdvertisingExpense[];
};

export type AdvertisingExpense = {
  commitmentId: string; expenseProjectId: string; gameProjectId: string | null; gameProjectName: string | null;
  studioName: string; label: string; currency: string; amount: string; status: string;
  paid: string; approved: number; planned: number; paidUsd: number; approvedUsd: number; plannedUsd: number;
  evidence: string | null;
};
export type AdvertisingGameFinancials = {
  adPaidUsd: number; adApprovedUsd: number; adPlannedUsd: number; adReportedUsd: number; adRecordedNativeUsd: number; adUntrackedUsd: number;
  hasUsdReport?: boolean;
};

export function requiredAdText(value: unknown, label: string, max = 250): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Error(`Invalid ${label}.`);
  return value.trim();
}
export function adReportView(value: unknown): AdReportView {
  if (value !== "Default" && value !== "AllUsers") throw new Error("Unsupported advertising report view.");
  return value;
}
export function adDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-") || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new Error("Use a valid YYYY-MM-DD report date.");
  return value;
}
export function normalizeAdSpendRows(rows: ReportedAdSpendInput[]): ReportedAdSpendInput[] {
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 20000) throw new Error("Import between 1 and 20,000 advertising rows.");
  const unique = new Map<string, ReportedAdSpendInput>();
  for (const row of rows) {
    if (row.currency !== "USD" && row.currency !== "Ad Credit") throw new Error("Keep USD and Ad Credit separate; unsupported payment unit.");
    const universeId = requiredAdText(row.universeId, "universe ID", 30);
    if (!/^\d+$/.test(universeId)) throw new Error("Universe ID must contain only digits. Resolve missing IDs before importing.");
    const normalized = {
      campaignId: requiredAdText(row.campaignId, "campaign ID", 100),
      campaignName: row.campaignName?.trim().slice(0, 500) ?? "",
      universeId, reportDate: adDate(row.reportDate),
      amount: parseAmount(requiredAdText(row.amount, "amount", 30)), currency: row.currency,
    };
    const key = JSON.stringify([normalized.campaignId, normalized.reportDate, normalized.currency]);
    const old = unique.get(key);
    if (old && (old.amount !== normalized.amount || old.universeId !== normalized.universeId)) throw new Error("Conflicting duplicate campaign/date/unit rows in this report.");
    unique.set(key, normalized);
  }
  return [...unique.values()];
}

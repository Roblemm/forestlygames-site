import { randomUUID } from "node:crypto";
import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import WebSocket from "ws";
import { eq } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { budgetSettings } from "@/db/schema";
import { parseAmount } from "./money";

neonConfig.webSocketConstructor = WebSocket;
export const PartnerStudio_FUNDING_SETTING_KEY = "gmg_funding";
const DEFAULT_SOURCE = "Initial owner-confirmed Coffee promise: $1,590 outstanding with $0 received against this promise. Later edits do not record a bank transfer.";
export type FundingReconciliation = {
  previousBudget: string; unpaidPromiseAtBaseline: string; fundedBaseline: string;
  difference: string; asOfDate: string; status: "unresolved"; notes: string; reviewSummary?: string;
};
export type GmgFunding = {
  promisedAmount: string; receivedAmount: string; outstandingAmount: string;
  notes: string; source: string; fundingReceivedTotal: string | null;
  fundingReceivedVerifiedAt: string | null; revision: string | null;
  reconciliation: FundingReconciliation | null;
};
type StoredFunding = {
  version: 1; promisedAmount: string; receivedAmount: string; notes: string; source: string;
  fundingReceivedTotal: string | null; fundingReceivedVerifiedAt: string | null;
  revisionId: string; updatedBy: string; updatedAt: string;
  reconciliation?: FundingReconciliation | null;
};
export type FundingEdit = {
  promisedAmount: string; receivedAmount: string; notes: string;
  fundingReceivedTotal: string | null; expectedRevision: string | null;
};
export type FundingMutation = FundingEdit & { actorLabel: string; actorUserId: string | null };
export type FundingActionResult = { ok: true } | { ok: false; error: string };
export type FundingClient = { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> };
class FundingInputError extends Error {}
const moneyCents = (v: string) => BigInt(v.replace(".", ""));
/** Historical comparison only: this snapshot never becomes a current debt or bank balance. */
export function normalizeFundingReconciliation(input: unknown): FundingReconciliation {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new FundingInputError("Invalid historical funding reconciliation.");
  const row = input as Record<string, unknown>;
  if (row.status !== "unresolved" || typeof row.notes !== "string" || row.notes.length > 4000 || typeof row.asOfDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.asOfDate)) throw new FundingInputError("Invalid historical funding reconciliation status, date or notes.");
  if (row.reviewSummary !== undefined && (typeof row.reviewSummary !== "string" || row.reviewSummary.length > 600)) throw new FundingInputError("Invalid historical funding review summary.");
  const timestamp = Date.parse(`${row.asOfDate}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== row.asOfDate) throw new FundingInputError("Use a valid historical funding reconciliation date.");
  const amounts: Record<string, string> = {};
  for (const field of ["previousBudget", "unpaidPromiseAtBaseline", "fundedBaseline", "difference"] as const) {
    if (typeof row[field] !== "string") throw new FundingInputError("Historical funding reconciliation amounts must be exact decimal strings.");
    try { amounts[field] = parseAmount(row[field]); }
    catch { throw new FundingInputError("Use non-negative exact-cent historical funding reconciliation amounts."); }
  }
  const calculated = moneyCents(amounts.previousBudget) - moneyCents(amounts.unpaidPromiseAtBaseline) - moneyCents(amounts.fundedBaseline);
  if (calculated < BigInt(0) || calculated !== moneyCents(amounts.difference)) throw new FundingInputError("Historical funding difference must equal previous budget minus baseline unpaid promise minus funded baseline.");
  return { previousBudget: amounts.previousBudget, unpaidPromiseAtBaseline: amounts.unpaidPromiseAtBaseline, fundedBaseline: amounts.fundedBaseline, difference: amounts.difference, asOfDate: row.asOfDate, status: "unresolved", notes: row.notes, ...(row.reviewSummary === undefined ? {} : { reviewSummary: row.reviewSummary as string }) };
}
function outstanding(promised: string, received: string) {
  const value = moneyCents(promised) - moneyCents(received);
  return `${value / BigInt(100)}.${(value % BigInt(100)).toString().padStart(2, "0")}`;
}
export function normalizeFundingEdit(input: FundingEdit): FundingEdit {
  let promisedAmount: string, receivedAmount: string, fundingReceivedTotal: string | null;
  try {
    promisedAmount = parseAmount(input.promisedAmount);
    receivedAmount = parseAmount(input.receivedAmount);
    fundingReceivedTotal = input.fundingReceivedTotal == null || input.fundingReceivedTotal.trim() === "" ? null : parseAmount(input.fundingReceivedTotal);
  } catch (error) { throw new FundingInputError(error instanceof Error ? error.message : "Enter valid funding amounts."); }
  if (moneyCents(receivedAmount) > moneyCents(promisedAmount)) throw new FundingInputError("Received against this promise cannot exceed its promised amount.");
  if (fundingReceivedTotal !== null && moneyCents(fundingReceivedTotal) < moneyCents(receivedAmount)) throw new FundingInputError("Funded budget cannot be less than the amount received against this promise.");
  const notes = input.notes.trim();
  if (notes.length > 4000) throw new FundingInputError("Keep funding notes under 4,000 characters.");
  if (fundingReceivedTotal !== null && !notes) throw new FundingInputError("Add a source note for the funded budget on the agreed reset basis.");
  if (input.expectedRevision !== null && (typeof input.expectedRevision !== "string" || !input.expectedRevision || input.expectedRevision.length > 100000)) throw new FundingInputError("Refresh the funding card before saving.");
  return { promisedAmount, receivedAmount, fundingReceivedTotal, notes, expectedRevision: input.expectedRevision };
}
function decode(raw: string | null): GmgFunding {
  if (raw === null) return { promisedAmount: "1590.00", receivedAmount: "0.00", outstandingAmount: "1590.00", notes: "Unreceived Coffee promise. Editing this card does not record a bank transfer. Earlier cumulative funding received has not been verified.", source: DEFAULT_SOURCE, fundingReceivedTotal: null, fundingReceivedVerifiedAt: null, revision: null, reconciliation: null };
  try {
    const row = JSON.parse(raw) as StoredFunding;
    if (row.version !== 1 || typeof row.promisedAmount !== "string" || typeof row.receivedAmount !== "string" || typeof row.notes !== "string" || typeof row.source !== "string" || typeof row.revisionId !== "string" || !(row.fundingReceivedTotal === null || typeof row.fundingReceivedTotal === "string") || !(row.fundingReceivedVerifiedAt === null || typeof row.fundingReceivedVerifiedAt === "string")) throw Error();
    const edit = normalizeFundingEdit({ ...row, expectedRevision: raw });
    const reconciliation = row.reconciliation == null ? null : normalizeFundingReconciliation(row.reconciliation);
    return { promisedAmount: edit.promisedAmount, receivedAmount: edit.receivedAmount, outstandingAmount: outstanding(edit.promisedAmount, edit.receivedAmount), notes: edit.notes, source: row.source, fundingReceivedTotal: edit.fundingReceivedTotal, fundingReceivedVerifiedAt: row.fundingReceivedVerifiedAt, revision: raw, reconciliation };
  } catch { throw new FundingInputError("Stored funding metadata needs review; no default amount has replaced it."); }
}
/** Read-only default: the old cap is never treated as verified total receipts. */
export async function getGmgFunding(db: Db = getDb()): Promise<GmgFunding> {
  const [row] = await db.select({ value: budgetSettings.value }).from(budgetSettings).where(eq(budgetSettings.key, PartnerStudio_FUNDING_SETTING_KEY)).limit(1);
  return decode(row?.value ?? null);
}
export async function saveGmgFunding(input: FundingMutation): Promise<GmgFunding> {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL is not set");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let client: PoolClient | undefined;
  try { client = await pool.connect(); return await runGmgFundingMutation(input, client as FundingClient); }
  finally { client?.release(); await pool.end(); }
}
/** One transaction: exact-text CAS, optional owner-supplied reset funded budget/cap, and audit. Never records cash. */
export async function runGmgFundingMutation(input: FundingMutation, client: FundingClient): Promise<GmgFunding> {
  const edit = normalizeFundingEdit(input), actor = input.actorLabel.trim();
  if (!actor || actor.length > 200) throw new FundingInputError("An owner actor is required.");
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('forestly-gmg-funding'))");
    const previous = (await client.query("SELECT value FROM budget_settings WHERE key=$1 FOR UPDATE", [PartnerStudio_FUNDING_SETTING_KEY])).rows[0];
    const raw = previous?.value == null ? null : String(previous.value);
    if (raw !== edit.expectedRevision) throw new FundingInputError("Funding changed. Refresh before saving.");
    const before = decode(raw), now = new Date().toISOString();
    const historicalSnapshot = raw === null ? null : (JSON.parse(raw) as StoredFunding).reconciliation ?? null;
    const after: StoredFunding = { version: 1, promisedAmount: edit.promisedAmount, receivedAmount: edit.receivedAmount, notes: edit.notes, source: raw === null ? DEFAULT_SOURCE : before.source, fundingReceivedTotal: edit.fundingReceivedTotal, fundingReceivedVerifiedAt: edit.fundingReceivedTotal === null ? null : edit.fundingReceivedTotal === before.fundingReceivedTotal ? before.fundingReceivedVerifiedAt : now, revisionId: randomUUID(), updatedBy: actor, updatedAt: now, reconciliation: historicalSnapshot };
    const next = JSON.stringify(after);
    const saved = raw === null
      ? await client.query("INSERT INTO budget_settings(key,value,updated_at) VALUES($1,$2,now()) ON CONFLICT(key) DO NOTHING RETURNING value", [PartnerStudio_FUNDING_SETTING_KEY, next])
      : await client.query("UPDATE budget_settings SET value=$2,updated_at=now() WHERE key=$1 AND value=$3 RETURNING value", [PartnerStudio_FUNDING_SETTING_KEY, next, raw]);
    if (saved.rows.length !== 1) throw new FundingInputError("Funding changed. Refresh before saving.");
    let capBefore: string | null = null, capChanged = false;
    if (edit.fundingReceivedTotal !== null) {
      const studio = (await client.query("SELECT id,overall_cap_amount::text AS cap FROM studios WHERE slug='gmg' FOR UPDATE")).rows[0];
      if (!studio) throw new FundingInputError("PartnerStudio studio is missing; the funding update was not saved.");
      capBefore = studio.cap == null ? null : parseAmount(String(studio.cap));
      if (capBefore !== edit.fundingReceivedTotal) {
        await client.query("UPDATE studios SET overall_cap_amount=$2,updated_at=now() WHERE id=$1", [studio.id, edit.fundingReceivedTotal]);
        capChanged = true;
      }
    }
    await client.query('INSERT INTO admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,"before","after",metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb)', [randomUUID(), actor, input.actorUserId, "gmg_funding_updated", "Updated Coffee promise and funded budget on agreed reset basis", "budget_setting", PartnerStudio_FUNDING_SETTING_KEY, JSON.stringify({ ...before, revision: undefined }), JSON.stringify(after), JSON.stringify({ capBefore, capChanged, bankTransferRecorded: false, fundedBudgetSource: edit.fundingReceivedTotal === null ? null : "Owner supplied funded budget on agreed reset basis, including already spent; " + edit.notes })]);
    await client.query("COMMIT");
    return decode(next);
  } catch (error) { await client.query("ROLLBACK"); throw error; }
}
/** Shared action boundary lets tests exercise authorization, safe failures and invalidation. */
export async function runGmgFundingFormAction(form: FormData, dependencies: {
  authorize: () => Promise<{ actorLabel: string; actorUserId: string | null }>;
  save: (input: FundingMutation) => Promise<unknown>;
  invalidate: () => void;
}): Promise<FundingActionResult> {
  let saved = false;
  try {
    const actor = await dependencies.authorize();
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const rawRevision = String(form.get("expectedRevision") ?? "");
    const edit = normalizeFundingEdit({ promisedAmount: value("promisedAmount"), receivedAmount: value("receivedAmount") || "0.00", fundingReceivedTotal: value("fundingReceivedTotal") || null, notes: value("notes"), expectedRevision: rawRevision || null });
    await dependencies.save({ ...edit, ...actor });
    saved = true;
    dependencies.invalidate();
    return { ok: true };
  } catch (error) {
    if (saved) return { ok: false, error: "Funding was saved, but this view could not refresh. Reload before editing again." };
    const message = error instanceof Error ? error.message : "";
    return { ok: false, error: error instanceof FundingInputError || message === "Owner access required" || message === "Unauthorized" ? message : "Could not save funding. Refresh and try again." };
  }
}

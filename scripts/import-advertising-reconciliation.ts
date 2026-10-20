/**
 * Audited, additive import of the October 20 annual account report.
 * Default mode validates local evidence only. --apply writes only the five new
 * reconciliation tables, plus the exact 0029 migration receipt with --migrate.
 * Evidence files and receipts must remain outside the repository.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import WebSocket from "ws";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { Db } from "../src/db";
import { advertisingBudgets, financeReconciliationBaselines } from "../src/db/schema";
import { normalizeAdSpendRows, type AdCurrency, type ReportedAdSpendInput } from "../src/lib/budget/advertising";
import { importReportedAdSpendRows, savePaymentFundingDetails, setAdvertisingGameMapping } from "../src/lib/budget/queries/advertising";
import { parseAmount } from "../src/lib/budget/money";
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

export const AD_ACCOUNT = "e2240ba8-2b2f-40f2-a056-edd21553ef22";
export const CUTOFF = "2026-09-21";
const MIGRATION_TAG = "0029_advertising_reconciliation";
const LEGACY_0027_TIMESTAMP = 1789779600000;
const LEGACY_0027_SQL_HASH = "5ee7b9aa43dcf101e3067c4b6da0881654ae4202f266cc5a926e9d3a05cd920e";
const LEGACY_COPIED_0028_HASH = "9c943f5662245badf6990df793f9a3feeed37863ab5c85d29a8b063a38838bd4";
const STUDIO_IDS = { "Moonlit Studio": "6a431f83-2900-45f5-9fb2-eb1ced3acbe2", "Forestly Games": "5258411a-0bdc-4d4b-a4d1-0bc256c6a0f2" } as const;
const EXPECTED_GAMES: Record<string, [keyof typeof STUDIO_IDS | null, string | null]> = {
  "10035960918": ["Moonlit Studio", "5baf9122-79c1-46bc-9338-5ddd97657681"],
  "10148223558": [null, null],
  "10163773457": ["Moonlit Studio", "39a5acd7-8e8f-4322-bb18-82516693a40b"],
  "10275046115": ["Moonlit Studio", "0dd00646-1800-40c7-a763-1d40545ec64d"],
  "10301116862": ["Moonlit Studio", "57c572b9-4ceb-4b63-a070-6711cf0d036d"],
  "10382108608": ["Moonlit Studio", "a3e144c1-e0f0-413c-b69e-b99a7192cfc8"],
  "10438783414": ["Moonlit Studio", "1cb897ab-1239-4235-b67d-d4249f9b37c2"],
  "10447693978": ["Moonlit Studio", "4b244cf4-b392-4c7e-9879-a1f46c9662b4"],
  "10581565537": ["Moonlit Studio", null],
  "3380912149": [null, null], "3477528442": [null, null], "5111019786": [null, null],
  "6696709780": [null, null], "7478609036": [null, null], "7937442146": [null, null], "9527009515": [null, null],
  "9560207033": ["Forestly Games", "7850966f-c441-4b7e-9848-b94dbe257d20"],
  "9848348280": ["Forestly Games", "14e620bd-4d83-4b0b-a389-fcb37d5d18fe"],
};
export const PROTECTED_TABLES = ["payments", "commitments", "projects", "studios", "ledger_accounts", "funding_sources", "resource_lines", "budget_settings", "open_roles"] as const;
const AGREED_POSITION = "Additional $3,000 studio funding effective September 21, 2026, with a separate $500 total bonus pool. Preserve the $1,590 prior/current expense carry-forward confirmed by the owners as of September 22. That carry-forward is not a receipt or a new exact-dollar confirmation by Coffee. Existing bonus allocations, payments, commitments, studio caps and project budgets remain unchanged. Historical ad delivery does not increase Coffee's obligations, and old costs were not waived or reset to zero.";
const NOTES = "The source establishes a calendar date, not an exact effective timestamp or timezone. September 21 is used for report-date comparisons; payment comparisons use America/Indianapolis business dates. The $500 is the total bonus pool, not all remaining or received. The later rounded $1,600 refers to the $1,590 carry-forward and is not added again. The later $600 Codex request is not recorded as new approved funding. Opening bank balance is deliberately null because cash is shared and this agreement does not establish a bank opening balance. Reported advertising has unknown funding. No cash payments are created; optional bank-match review notes do not identify a payer or confirm a source account.";

type JsonObject = Record<string, unknown>;
type SourceMessage = JsonObject & { id: string; url: string; content?: string };
export type ImportPlan = {
  rows: ReportedAdSpendInput[];
  mappings: Array<{sourceAccountId: string; universeId: string; label: string; studioId: string | null; projectId: string | null; actorLabel: string}>;
  baseline: {key: string; studioId: string; cutoffAt: string; agreedPosition: string; sourceUrl: string; sourceMessages: SourceMessage[]; openingBankBalance: null; notes: string};
  sourceFilename: string;
};
export type CliOptions = { annualPath: string; resetPath: string; receiptPath?: string; bankReviewPath?: string; legacyGap?: string; acknowledgeHashCopy0027: boolean; apply: boolean; migrate: boolean };
export type CandidateFundingContext = {paymentId: string; amount: string; evidence: string; notes: string};
const assert: (condition: unknown, message: string) => asserts condition = (condition, message) => { if (!condition) throw new Error(message); };
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const obj = (value: unknown, name: string): JsonObject => { assert(value && typeof value === "object" && !Array.isArray(value), `${name} must be an object.`); return value as JsonObject; };
const arr = (value: unknown, name: string): unknown[] => { assert(Array.isArray(value), `${name} must be an array.`); return value; };

export function parseImportArgs(args: string[]): CliOptions {
  const values = new Map<string, string>();
  let apply = false, migrate = false, acknowledgeHashCopy0027 = false;
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === "--apply") { assert(!apply, "Duplicate --apply."); apply = true; }
    else if (key === "--migrate") { assert(!migrate, "Duplicate --migrate."); migrate = true; }
    else if (key === "--acknowledge-legacy-hash-copy-0027") { assert(!acknowledgeHashCopy0027, "Duplicate legacy hash-copy acknowledgement."); acknowledgeHashCopy0027 = true; }
    else {
      assert(["--annual", "--reset", "--receipt", "--bank-review", "--acknowledge-legacy-journal-gap"].includes(key), `Unknown argument ${key}.`);
      assert(!values.has(key) && args[i + 1] && !args[i + 1].startsWith("--"), `Missing or duplicate ${key}.`);
      values.set(key, args[++i]);
    }
  }
  assert(values.has("--annual") && values.has("--reset"), "Usage: tsx scripts/import-advertising-reconciliation.ts --annual <private annual.json> --reset <private reset.json> [--receipt <private receipt.json>] [--apply [--migrate]]");
  assert(!migrate || apply, "--migrate requires explicit --apply.");
  assert(!apply || values.has("--receipt"), "--apply requires a private --receipt path.");
  const legacyGap = values.get("--acknowledge-legacy-journal-gap");
  assert(!legacyGap || legacyGap === "0015_onboarding_system", "Only the independently checked 0015 journal gap can be acknowledged.");
  return { annualPath: values.get("--annual")!, resetPath: values.get("--reset")!, receiptPath: values.get("--receipt"), bankReviewPath: values.get("--bank-review"), legacyGap, acknowledgeHashCopy0027, apply, migrate };
}

/** Reject paths inside this checkout, including symlink/junction destinations. */
export function privatePath(path: string, root = process.cwd(), output = false): string {
  const resolved = resolve(path);
  const real = output ? resolve(realpathSync(dirname(resolved)), basename(resolved)) : realpathSync(resolved);
  const rel = relative(realpathSync(root), real);
  assert(isAbsolute(rel) || rel === ".." || rel.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`), "Keep private evidence and receipts outside the repository.");
  return real;
}

export function validateImportEvidence(annualInput: unknown, resetInput: unknown): ImportPlan {
  const annual = obj(annualInput, "Annual evidence"), reset = obj(resetInput, "Reset evidence");
  assert(annual.campaignCSV === "Roblox_Campaigns_Default_DailyBreakdown_2025-10-20_2026-10-20.csv", "Only the audited annual Campaigns Default source is accepted.");
  assert(annual.requestedStart === "2025-10-20" && annual.requestedEnd === "2026-10-20", "Unexpected report interval.");
  assert(annual.completeForExportedBillingAccount === true, "Account coverage is unverified.");
  const rawRows = arr(annual.rows, "Annual rows");
  assert(rawRows.length === 797 && annual.normalizedRowCount === 797, "Expected exactly 797 annual rows.");
  assert(arr(annual.unresolvedUniverseMappings, "Unresolved mappings").length === 0 && arr(annual.duplicateKeys, "Duplicate keys").length === 0, "Resolve mapping/duplicate issues before importing.");
  const sourceFilename = "RobloxAdsReport_e2240ba8_2026-10-20T15-20-40.zip";
  const rows = normalizeAdSpendRows(rawRows.map(value => {
    const r = obj(value, "Ad row");
    assert(r.coverage === "annual_account" && r.sourceCSV === annual.campaignCSV && r.sourceFilename === sourceFilename, "Mixed source or report view in annual rows.");
    const date = String(r.date);
    assert(date >= "2025-10-20" && date <= "2026-10-20", "Row is outside audited annual range.");
    return { campaignId: String(r.campaignID), campaignName: String(r.campaignName ?? ""), universeId: String(r.universeID), reportDate: date, amount: String(r.spent), currency: r.unit as AdCurrency };
  }));
  assert(rows.length === 797 && new Set(rows.map(r => r.campaignId)).size === 58 && new Set(rows.map(r => r.universeId)).size === 18, "Annual campaign/game identity counts differ.");
  const totals: Record<AdCurrency, bigint> = { USD: BigInt(0), "Ad Credit": BigInt(0) };
  for (const row of rows) totals[row.currency] += BigInt(row.amount.replace(".", ""));
  assert(totals.USD === BigInt(285621) && totals["Ad Credit"] === BigInt(5268), "Annual totals must be 2,856.21 USD plus 52.68 Ad Credit.");
  const mappings = new Map<string, ImportPlan["mappings"][number]>();
  for (const value of arr(annual.games, "Game mappings")) {
    const game = obj(value, "Game mapping"), universeId = String(game.universeID), expected = EXPECTED_GAMES[universeId];
    assert(expected, `Unexpected universe ${universeId}.`);
    const [studioName, projectId] = expected;
    assert(game.websiteProjectId === projectId, `Verified project mapping changed for universe ${universeId}.`);
    assert(game.sourceStudioForReview === (studioName ?? "Unassigned/outside current website projects"), `Source studio mapping changed for universe ${universeId}.`);
    const mapping = { sourceAccountId: AD_ACCOUNT, universeId, label: String(game.game), studioId: studioName ? STUDIO_IDS[studioName] : null, projectId, actorLabel: "Owner-authorized advertising reconciliation CLI" };
    const previous = mappings.get(universeId);
    assert(!previous || JSON.stringify(previous) === JSON.stringify(mapping), `Conflicting mapping units for ${universeId}.`);
    mappings.set(universeId, mapping);
  }
  assert(mappings.size === 18 && rows.every(r => mappings.has(r.universeId)), "Missing game mappings.");
  const cutoff = obj(reset.cutoffRecommendation, "Reset cutoff"), amounts = obj(reset.recognizedAmounts, "Recognized amounts");
  assert(cutoff.effectiveDate === CUTOFF && cutoff.effectiveTime === null && cutoff.timeZone === null, "The verified cutoff is September 21, calendar date only.");
  assert(amounts.newPolishingFundingPromisedUSD === "3000.00" && amounts.separateTotalBonusPoolPromisedUSD === "500.00" && amounts.legacyExpenseCarryForwardAsOfSep22USD === "1590.00", "Reset evidence amounts changed; requires a new review.");
  const messages = arr(reset.sources, "Reset source messages").map(v => obj(v, "Source message") as SourceMessage);
  for (const id of ["1547416792736202873", "1548519211134091265", "1552081412205576213", "1552104103197409311"]) {
    const message = messages.find(m => m.id === id);
    assert(message && /^https:\/\/discord\.com\/channels\//.test(message.url), `Missing verified agreement source ${id}.`);
  }
  return { rows, mappings: [...mappings.values()], sourceFilename, baseline: { key: "coffee-gmg", studioId: STUDIO_IDS["Moonlit Studio"], cutoffAt: CUTOFF, agreedPosition: AGREED_POSITION, sourceUrl: messages.find(m => m.id === "1548519211134091265")!.url, sourceMessages: messages, openingBankBalance: null, notes: NOTES } };
}

/** Candidate context is never a confirmation of payer, source account, work phase or matching. */
export function validateBankReviewContext(value: unknown): CandidateFundingContext[] {
  const review = obj(value, "Bank review"), bank = obj(review.bank, "Bank review details");
  assert(obj(review.effectiveCutoff, "Bank review cutoff").date === CUTOFF, "Bank review cutoff differs.");
  const websiteRows = arr(bank.postCutoffWebsiteUSDPaymentRows, "Website payment evidence").map(v => obj(v, "Website payment row"));
  assert(websiteRows.length === 11, "Expected the reviewed 11 existing USD payments.");
  const paymentsById = new Map(websiteRows.map(r => [String(r.id), r]));
  assert(paymentsById.size === 11 && websiteRows.every(r => r.currency === "USD" && r.status === "Recorded" && r.autoActualPaidUpdate === false), "Only existing recorded USD payments with automatic updates disabled are accepted.");
  const total = websiteRows.reduce((sum,r) => sum + BigInt(parseAmount(String(r.amount), true).replace(".", "")), BigInt(0));
  assert(total === BigInt(148500), "Reviewed USD payment total must remain 1,485.00.");
  const context = new Map<string, CandidateFundingContext>();
  for (const value of arr(bank.candidates, "Bank candidates")) {
    const candidate = obj(value, "Bank candidate");
    assert(candidate.autoPaymentUpdate === false, "Confirmed/automatic bank matches require separate human review.");
    const ids = arr(candidate.websitePaymentIds, "Candidate payment IDs").map(String);
    assert(ids.length > 0, "Candidate has no existing payment IDs.");
    const candidateSum = ids.reduce((sum,id) => {
      const row = paymentsById.get(id);
      assert(row, `Candidate payment ${id} is absent from the reviewed existing payment list.`);
      return sum + BigInt(parseAmount(String(row.amount), true).replace(".", ""));
    }, BigInt(0));
    assert(candidateSum === BigInt(parseAmount(String(candidate.bankDebitUSD), true).replace(".", "")), "Candidate split payment total differs from bank debit.");
    for (const id of ids) {
      assert(!context.has(id), `Multiple bank candidates for ${id}; review manually.`);
      const row = paymentsById.get(id)!;
      const evidence = `Candidate match — unconfirmed. Export: ${basename(String(bank.sourceCSV))}; bank date: ${String(candidate.bankDate)}; merchant: ${String(candidate.bankDescription)}; debit USD ${String(candidate.bankDebitUSD)}. This does not confirm payer or source account.`;
      const notes = `Confidence: ${String(candidate.confidence)}. ${String(candidate.notes ?? "")} Work scope: ${String(row.scopeEvidenceClassification ?? "UNVERIFIED")}. ${String(row.scopeEvidenceNote ?? "Payment date does not establish original work phase or funding.")}`;
      assert(evidence.length <= 4000 && notes.length <= 4000, "Candidate review text is too long.");
      context.set(id, { paymentId: id, amount: parseAmount(String(row.amount), true), evidence, notes });
    }
  }
  assert(context.size === 11, "All 11 reviewed USD payments need candidate context; no payer may be guessed.");
  return [...context.values()];
}

type MigrationRecord = {hash: string; created_at: string | number};
type LocalMigration = {tag: string; when: number; hash: string; sql: string};
function localMigrations(): LocalMigration[] {
  const journal = JSON.parse(readFileSync(resolve("drizzle/meta/_journal.json"), "utf8")) as {entries: Array<{tag: string; when: number}>};
  return journal.entries.filter(e => Number(e.tag.slice(0, 4)) <= 29).map(e => {
    const text = readFileSync(resolve("drizzle", `${e.tag}.sql`), "utf8");
    return { ...e, sql: text, hash: sha256(text) };
  });
}
export function checkMigrationLedger(local: LocalMigration[], recorded: MigrationRecord[], acknowledgedGap?: string, acknowledgeHashCopy0027 = false): boolean {
  const target = local.find(m => m.tag === MIGRATION_TAG);
  assert(target && local.length === 30, "Expected the complete local 0000–0029 journal.");
  const isAcknowledgedCopy = (migration: LocalMigration, receipt: MigrationRecord) => acknowledgeHashCopy0027
    && migration.tag === "0027_onboarding_payment_currency" && migration.when === LEGACY_0027_TIMESTAMP
    && migration.hash === LEGACY_0027_SQL_HASH && Number(receipt.created_at) === LEGACY_0027_TIMESTAMP
    && receipt.hash === LEGACY_COPIED_0028_HASH
    && local.find(m => m.tag === "0028_owner_payment_initiations_compat")?.hash === LEGACY_COPIED_0028_HASH;
  for (const migration of local.filter(m => m.tag !== MIGRATION_TAG)) {
    const receipts = recorded.filter(r => Number(r.created_at) === migration.when);
    if (migration.tag === acknowledgedGap && receipts.length === 0) continue;
    assert(receipts.length === 1 && (receipts[0].hash === migration.hash || isAcknowledgedCopy(migration, receipts[0])), `Prior migration ${migration.tag} is missing or differs. Reconcile migration history separately; this command will not apply it.`);
  }
  assert(recorded.every(r => local.some(m => m.when === Number(r.created_at) && (m.hash === r.hash || isAcknowledgedCopy(m, r)))), "Database has unknown or newer migrations; review before importing.");
  const current = recorded.filter(r => Number(r.created_at) === target.when);
  assert(current.length <= 1 && (!current.length || current[0].hash === target.hash), "0029 migration receipt differs from the local SQL.");
  return current.length === 1;
}

/** Read-only verification of the one known historical journal gap; never adopts its receipt. */
async function verifyLegacyGapSchema(client: QueryClient) {
  const expected: Record<string, string[]> = {
    open_roles: ["filled_by_commitment_id"],
    agreement_threads: ["manager_id", "open_role_id", "proposed_role", "proposed_amount_usd", "proposed_due_date", "hire_agreed_at", "manager_agreed_at", "owner_agreed_at", "signoff_message_id", "notes"],
    project_onboardings: ["id", "discord_user_id", "project_id", "manager_id", "role", "agreement_thread_id", "panel_channel_id", "panel_message_id", "channel_access_granted_at", "status", "created_at", "updated_at"],
  };
  const columns = await client.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY table_name,column_name", [Object.keys(expected)]);
  for (const [table, names] of Object.entries(expected)) for (const name of names) assert(columns.rows.some(c => c.table_name === table && c.column_name === name), `Acknowledged 0015 schema is incomplete: ${table}.${name}.`);
  const constraints = await client.query("SELECT c.conname,pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' AND c.conname=ANY($1::text[]) ORDER BY c.conname", [["open_roles_filled_by_commitment_id_fk", "agreement_threads_manager_id_fk", "agreement_threads_open_role_id_fk", "project_onboardings_discord_user_id_fk", "project_onboardings_project_id_fk", "project_onboardings_manager_id_fk", "project_onboardings_agreement_thread_id_fk"]]);
  assert(constraints.rows.length === 7, "Acknowledged 0015 schema lacks expected foreign keys.");
  return { acknowledgedGap: "0015_onboarding_system", columns: columns.rows, constraints: constraints.rows, olderMigrationExecuted: false, olderReceiptInserted: false, limitation: "Verifies the deployed schema for this additive import; the historical journal gap remains explicit." };
}

async function verifyLegacyHashCopy0027Schema(client: QueryClient, recorded: MigrationRecord[]) {
  const columns = await client.query("SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND ((table_name='agreement_threads' AND column_name='proposed_currency') OR (table_name='payment_initiations' AND column_name=ANY($1::text[]))) ORDER BY table_name,column_name", [["owner_notified_at", "owner_completed_at", "owner_completed_by_discord_user_id"]]);
  const currency = columns.rows.find(c => c.table_name === "agreement_threads" && c.column_name === "proposed_currency");
  assert(currency && currency.data_type === "text" && currency.is_nullable === "NO" && currency.column_default === "'USD'::text", "Acknowledged 0027 copy requires proposed_currency TEXT NOT NULL DEFAULT 'USD'.");
  for (const [name,type] of [["owner_notified_at", "timestamp with time zone"], ["owner_completed_at", "timestamp with time zone"], ["owner_completed_by_discord_user_id", "text"]]) {
    assert(columns.rows.some(c => c.table_name === "payment_initiations" && c.column_name === name && c.data_type === type), `Acknowledged 0027 copy requires deployed 0028 column ${name}.`);
  }
  const constraints = await client.query("SELECT c.conname,pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' AND c.conrelid='public.payment_initiations'::regclass AND c.conname='payment_initiations_owner_completed_by_discord_user_id_fk'");
  assert(constraints.rows.length === 1 && /FOREIGN KEY \(owner_completed_by_discord_user_id\) REFERENCES (?:public\.)?discord_users\(id\) ON DELETE SET NULL/.test(constraints.rows[0].definition), "Acknowledged 0027 copy requires the deployed 0028 owner-completion foreign key.");
  return { acknowledgedAnomaly: "0027 receipt copied the 0028 hash", timestamp: LEGACY_0027_TIMESTAMP, observedReceipt: recorded.find(r => Number(r.created_at) === LEGACY_0027_TIMESTAMP), expected0027SqlSha256: LEGACY_0027_SQL_HASH, knownCopied0028Sha256: LEGACY_COPIED_0028_HASH, columns: columns.rows, constraints: constraints.rows, olderMigrationExecuted: false, olderReceiptUpdated: false };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableJson((value as JsonObject)[key])).join(",") + "}";
  return JSON.stringify(value);
}

type QueryClient = Pick<PoolClient, "query">;
export async function protectedFinancialSnapshot(client: QueryClient) {
  const tables: Record<string, {count: number; sha256: string}> = {};
  for (const name of PROTECTED_TABLES) {
    const result = await client.query(`SELECT count(*)::text AS count, coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb)::text AS canonical FROM "${name}" t`);
    tables[name] = { count: Number(result.rows[0].count), sha256: sha256(result.rows[0].canonical) };
  }
  const result = await client.query(`SELECT c.currency,p.status,coalesce(sum(p.amount),0)::text AS native_amount,count(*)::int AS rows FROM payments p JOIN commitments c ON c.id=p.commitment_id GROUP BY c.currency,p.status ORDER BY c.currency,p.status`);
  const commitmentsSummary = await client.query(`SELECT currency,status,sum(amount)::text AS native_amount,count(*)::int AS rows FROM commitments GROUP BY currency,status ORDER BY currency,status`);
  const settings = await client.query("SELECT slug,overall_cap_amount::text FROM studios ORDER BY slug");
  const projectAllocations = await client.query("SELECT owning_studio_id::text,coalesce(sum(project_budget_amount),0)::text AS allocated FROM projects GROUP BY owning_studio_id ORDER BY owning_studio_id");
  return { tables, nativePaymentSums: result.rows, nativeCommitmentSums: commitmentsSummary.rows, studioCaps: settings.rows, projectAllocations: projectAllocations.rows };
}

async function applyPlan(plan: ImportPlan, migrate: boolean, receipt: JsonObject, save: () => void, acknowledgedGap?: string, bankContext: CandidateFundingContext[] = [], acknowledgeHashCopy0027 = false) {
  loadEnvForCli();
  assert(process.env.DATABASE_URL, "DATABASE_URL is not set.");
  neonConfig.webSocketConstructor = WebSocket;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  let inTransaction = false;
  let commitAttempted = false, committed = false;
  try {
    await client.query("BEGIN"); inTransaction = true;
    await client.query("SET LOCAL lock_timeout='10s'");
    await client.query("SET LOCAL statement_timeout='60s'");
    await client.query("SELECT pg_advisory_xact_lock(198621,29)");
    const recorded = await client.query<MigrationRecord>("SELECT hash,created_at FROM drizzle.__drizzle_migrations ORDER BY created_at");
    const migrations = localMigrations(), registered = checkMigrationLedger(migrations, recorded.rows, acknowledgedGap, acknowledgeHashCopy0027), target = migrations.find(m => m.tag === MIGRATION_TAG)!;
    if (acknowledgedGap) receipt.legacyJournalGap = await verifyLegacyGapSchema(client);
    if (acknowledgeHashCopy0027) receipt.legacyHashCopy0027 = await verifyLegacyHashCopy0027Schema(client, recorded.rows);
    receipt.migration = { tag: target.tag, sha256: target.hash, timestamp: target.when, alreadyRegistered: registered };
    assert(registered || migrate, "0029 is not registered; explicitly add --migrate to apply only this additive migration.");
    await client.query(`LOCK TABLE ${PROTECTED_TABLES.map(t => `"${t}"`).join(",")} IN SHARE MODE`);
    const before = await protectedFinancialSnapshot(client);
    receipt.before = before; save();
    if (!registered) {
      await client.query(target.sql);
      await client.query("INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES($1,$2)", [target.hash, target.when]);
    }
    const transactionDb = drizzle(client) as unknown as Db;
    for (const [name, id] of Object.entries(STUDIO_IDS)) {
      const actual = await client.query("SELECT name FROM studios WHERE id=$1", [id]);
      assert(actual.rows.length === 1 && actual.rows[0].name === name, `Studio identity ${name} changed.`);
      await transactionDb.insert(advertisingBudgets).values({ studioId: id, name: "Advertising", notes: "Reported delivery attribution only. No cap allocation, liability or cash balance is created." }).onConflictDoNothing();
    }
    for (const mapping of plan.mappings) {
      const existing = await client.query("SELECT studio_id,project_id,label FROM advertising_game_mappings WHERE source_account_id=$1 AND universe_id=$2", [AD_ACCOUNT, mapping.universeId]);
      if (existing.rows.length) {
        assert(existing.rows[0].studio_id === mapping.studioId && existing.rows[0].project_id === mapping.projectId && existing.rows[0].label === mapping.label, `Existing manual mapping for ${mapping.universeId} differs; preserve it for review.`);
      } else await setAdvertisingGameMapping(mapping, transactionDb);
    }
    const oldBaseline = await client.query("SELECT studio_id,cutoff_date::text,agreed_position,source_url,source_messages,opening_bank_balance FROM finance_reconciliation_baselines WHERE key='coffee-gmg'");
    if (oldBaseline.rows.length) {
      const b = oldBaseline.rows[0];
      assert(b.studio_id === plan.baseline.studioId && b.cutoff_date === CUTOFF && b.agreed_position === plan.baseline.agreedPosition && b.source_url === plan.baseline.sourceUrl && stableJson(b.source_messages) === stableJson(plan.baseline.sourceMessages) && b.opening_bank_balance === null, "Existing immutable baseline differs. Review it without overwriting.");
    } else await transactionDb.insert(financeReconciliationBaselines).values(plan.baseline);
    receipt.importResult = await importReportedAdSpendRows({ rows: plan.rows, sourceAccountId: AD_ACCOUNT, reportView: "Default", sourceFilename: plan.sourceFilename, actorLabel: "Owner-authorized advertising reconciliation CLI" }, transactionDb);
    const fundingReview = { createdUnknown: 0, preservedExisting: 0 };
    for (const candidate of bankContext) {
      const current = await client.query("SELECT p.amount::text,p.status,c.currency,f.payment_id FROM payments p JOIN commitments c ON c.id=p.commitment_id LEFT JOIN payment_funding_details f ON f.payment_id=p.id WHERE p.id=$1", [candidate.paymentId]);
      assert(current.rows.length === 1 && current.rows[0].status === "Recorded" && current.rows[0].currency === "USD" && parseAmount(current.rows[0].amount) === candidate.amount, `Existing payment ${candidate.paymentId} changed; review candidate context again.`);
      if (current.rows[0].payment_id) { fundingReview.preservedExisting++; continue; }
      await savePaymentFundingDetails({ paymentId: candidate.paymentId, paidBy: "unknown", accountLabel: null, evidence: candidate.evidence, notes: candidate.notes, expectedUpdatedAt: null, actorLabel: "Owner-authorized reconciliation candidate context" }, transactionDb);
      fundingReview.createdUnknown++;
    }
    receipt.fundingReviewContext = fundingReview;
    const imported = await client.query("SELECT currency,sum(amount)::text AS amount,count(*)::int AS rows FROM reported_ad_spend WHERE source_account_id=$1 AND report_view='Default' GROUP BY currency ORDER BY currency", [AD_ACCOUNT]);
    receipt.importedTotals = imported.rows;
    assert(imported.rows.length === 2 && imported.rows.find(r => r.currency === "USD")?.amount === "2856.21" && imported.rows.find(r => r.currency === "Ad Credit")?.amount === "52.68" && imported.rows.reduce((n,r) => n + r.rows, 0) === 797, "Stored account totals do not exactly match the audited report.");
    const after = await protectedFinancialSnapshot(client);
    receipt.after = after;
    assert(JSON.stringify(before) === JSON.stringify(after), "Protected financial state changed. Entire import will be rolled back.");
    receipt.financialStateUnchanged = true; receipt.status = "verified-before-commit"; save();
    receipt.status = "committing"; save(); commitAttempted = true;
    await client.query("COMMIT"); inTransaction = false; committed = true;
    receipt.status = "committed"; receipt.completedAt = new Date().toISOString(); save();
  } catch (error) {
    let rollbackConfirmed = false;
    if (inTransaction) { try { await client.query("ROLLBACK"); rollbackConfirmed = true; } catch { /* Preserve the original error and do not claim rollback. */ } }
    receipt.status = committed ? "committed-receipt-write-failed" : commitAttempted ? "commit-outcome-unknown" : rollbackConfirmed ? "rolled-back" : "preflight-failed";
    receipt.error = error instanceof Error ? error.message : "Import failed";
    try { save(); } catch { /* Caller still receives the failure; last durable receipt retains its earlier status. */ }
    throw error;
  } finally {
    client.release(); await pool.end();
  }
}

export async function main(args = process.argv.slice(2)) {
  const options = parseImportArgs(args);
  const annualPath = privatePath(options.annualPath), resetPath = privatePath(options.resetPath);
  const annualBytes = readFileSync(annualPath), resetBytes = readFileSync(resetPath);
  const plan = validateImportEvidence(JSON.parse(annualBytes.toString("utf8")), JSON.parse(resetBytes.toString("utf8")));
  const bankReviewPath = options.bankReviewPath ? privatePath(options.bankReviewPath) : undefined;
  const bankBytes = bankReviewPath ? readFileSync(bankReviewPath) : undefined;
  const bankContext = bankBytes ? validateBankReviewContext(JSON.parse(bankBytes.toString("utf8"))) : [];
  const receiptPath = options.receiptPath ? privatePath(options.receiptPath, process.cwd(), true) : undefined;
  assert(!receiptPath || (!existsSync(receiptPath) && receiptPath !== annualPath && receiptPath !== resetPath && receiptPath !== bankReviewPath), "Choose a new receipt path; existing files are never overwritten.");
  const receipt: JsonObject = { version: 1, status: options.apply ? "preflight" : "dry-run-local-validation", startedAt: new Date().toISOString(), sourceAccountId: AD_ACCOUNT, sourceInputs: { annual: { path: annualPath, sha256: sha256(annualBytes) }, reset: { path: resetPath, sha256: sha256(resetBytes) }, ...(bankBytes ? { bankReview: {path: bankReviewPath, sha256: sha256(bankBytes)} } : {}) }, plan: { advertisingBudgets: 2, gameMappings: plan.mappings.length, reportView: "Default", rows: plan.rows.length, totals: { USD: "2856.21", "Ad Credit": "52.68" }, cutoffDate: CUTOFF, openingBankBalance: null, createsPayments: false, modifiesExistingBudgets: false, unknownPayerCandidateContexts: bankContext.length, confirmsBankMatches: false }, agreedPosition: plan.baseline.agreedPosition };
  let reserved = false;
  const save = () => { if (receiptPath) { writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n", { encoding: "utf8", flag: reserved ? "w" : "wx", mode: 0o600 }); reserved = true; } };
  save();
  if (options.apply) await applyPlan(plan, options.migrate, receipt, save, options.legacyGap, bankContext, options.acknowledgeHashCopy0027);
  console.log(JSON.stringify({ status: receipt.status, plan: receipt.plan, financialStateUnchanged: receipt.financialStateUnchanged ?? null, receiptPath: receiptPath ?? null }, null, 2));
  return receipt;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve("scripts/import-advertising-reconciliation.ts")) {
  void main().catch(error => { console.error(error instanceof Error ? error.message : "Advertising import failed."); process.exitCode = 1; });
}

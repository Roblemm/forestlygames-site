import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { commitments, payments } from "@/db/schema";
import { paymentAmountUsdSql } from "./currency-sql";
import { remainingCommitmentSql } from "./remaining-sql";
import { remainingReservations } from "./reservations";
import { normalizeAdSpendRows, type ReportedAdSpendInput } from "./advertising";
import { getAdvertisingDashboardData, getProjectReportedAdvertisingCosts, importReportedAdSpendRows, savePaymentFundingDetails, setAdvertisingGameMapping } from "./queries/advertising";

const pg = new PGlite();
const db = drizzle(pg) as unknown as Db;
const studio = "11111111-1111-4111-8111-111111111111", otherStudio = "22222222-2222-4222-8222-222222222222";
const project = "33333333-3333-4333-8333-333333333333", otherProject = "44444444-4444-4444-8444-444444444444";
const commitment = "55555555-5555-4555-8555-555555555555", payment = "66666666-6666-4666-8666-666666666666";
const migration = readFileSync("drizzle/0029_advertising_reconciliation.sql", "utf8");
beforeEach(async () => {
  await pg.exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
    CREATE TABLE studios(id uuid PRIMARY KEY,name text,slug text,overall_cap_amount numeric);
    CREATE TABLE projects(id uuid PRIMARY KEY,name text,owning_studio_id uuid REFERENCES studios(id),project_budget_amount numeric,counts_against_studio_cap boolean,is_overhead boolean);
    CREATE TABLE commitments(id uuid PRIMARY KEY,project_id uuid REFERENCES projects(id),amount numeric,currency text,status text,person_label text DEFAULT 'Test contractor');
    CREATE TABLE payments(id uuid PRIMARY KEY,commitment_id uuid REFERENCES commitments(id),amount numeric,status text,method text,paid_at timestamptz);
    CREATE TABLE budget_settings(key text,value text);
    INSERT INTO budget_settings VALUES('robux_to_usd','0.0035');
    INSERT INTO studios VALUES('${studio}','PartnerStudio','gmg',5000),('${otherStudio}','Forestly','forestly',null);
    INSERT INTO projects VALUES('${project}','Test game','${studio}',500,true,false),('${otherProject}','Other game','${otherStudio}',100,true,false);
    INSERT INTO commitments VALUES('${commitment}','${project}',200,'USD','APPROVED');
    INSERT INTO payments VALUES('${payment}','${commitment}',50,'Recorded','Coffee''s PartnerStudio Fund','2026-09-21T04:00:00Z');
  `);
  await pg.exec(migration);
});
after(() => pg.close());
const row = (amount = "10.00", extra: Partial<ReportedAdSpendInput> = {}): ReportedAdSpendInput => ({ campaignId: "campaign-1", universeId: "123", reportDate: "2026-09-21", currency: "USD", amount, ...extra });
const imported = (rows: ReportedAdSpendInput[], reportView = "Default") => importReportedAdSpendRows({ rows, reportView, sourceAccountId: "account", sourceFilename: "annual.csv", actorLabel: "Test owner" }, db);
const mapping = (projectId: string | null = project, studioId: string | null = studio) => setAdvertisingGameMapping({ sourceAccountId: "account", universeId: "123", label: "Test game", projectId, studioId, actorLabel: "Test owner" }, db);
async function addBaseline() {
  await pg.query(`INSERT INTO finance_reconciliation_baselines(key,studio_id,cutoff_date,agreed_position,source_url) VALUES('coffee-gmg',$1,'2026-09-21','Preserve existing agreed position','https://discord.com/channels/1/2/3')`, [studio]);
}

test("strict dates, exact amounts, units and conflicting duplicates are checked before writes", async () => {
  for (const amount of ["-1", "1.001", "NaN", "1e2", "123bad"]) assert.throws(() => normalizeAdSpendRows([row(amount)]));
  for (const reportDate of ["2026-02-30", "2026-9-21", "0000-01-01", "bad"]) assert.throws(() => normalizeAdSpendRows([row("1", { reportDate })]));
  assert.throws(() => normalizeAdSpendRows([row("1", { currency: "ROBUX" as "USD" })]));
  assert.throws(() => normalizeAdSpendRows([row("1", { universeId: "" })]));
  assert.throws(() => normalizeAdSpendRows([row("1"), row("2")]));
  assert.equal(normalizeAdSpendRows([row("0"), row("0.00")]).length, 1);
  await assert.rejects(imported([row()], "NewUsers"));
  assert.equal((await pg.query("select * from reported_ad_spend")).rows.length, 0);
});

test("repeat and overlap imports update stable keys, retain mappings, and never combine views or units", async () => {
  assert.equal((await imported([row(), row()])).changed, 1);
  assert.equal((await imported([row()])).changed, 0);
  await mapping();
  assert.equal((await imported([row("12.34"), row("3", { reportDate: "2026-09-22" })])).changed, 2);
  await imported([row("9")], "AllUsers");
  await imported([row("5", { currency: "Ad Credit" })]);
  const costs = await getProjectReportedAdvertisingCosts(project, db);
  assert.equal(costs.length, 3);
  assert.equal(costs.find(c => c.reportView === "Default" && c.currency === "USD")?.amount, "15.34");
  assert.equal(costs.find(c => c.reportView === "AllUsers")?.amount, "9.00");
  assert.equal(costs.find(c => c.currency === "Ad Credit")?.amount, "5.00");
  assert(costs.every(c => c.fundingLabel === "Unknown" && c.sinceResetAmount === null));
  assert.deepEqual(await getProjectReportedAdvertisingCosts(otherProject, db), []);
  const revisions = await pg.query<{revision: number}>("select revision from reported_ad_spend where report_view='Default' and currency='USD' and report_date='2026-09-21'");
  assert.equal(revisions.rows[0].revision, 2);
});

test("mapping studio constraints and immutable baseline are enforced by service and database", async () => {
  await assert.rejects(mapping(project, otherStudio), /must match/);
  await assert.rejects(pg.query("insert into advertising_game_mappings(source_account_id,universe_id,studio_id,project_id,label,updated_by) values('a','1',$1,$2,'x','test')", [otherStudio, project]), /must match/);
  await addBaseline();
  await assert.rejects(pg.exec("update finance_reconciliation_baselines set agreed_position='invented approval'"), /immutable/);
  await pg.exec("update finance_reconciliation_baselines set notes='Clarification only'");
  await pg.exec(migration); // additive migration is safely repeatable
});

test("baseline date provides account-wide comparisons and Indianapolis business dates without assigning funding", async () => {
  await imported([row("1", { reportDate: "2026-09-20" }), row("2")]);
  await mapping();
  await addBaseline();
  const data = await getAdvertisingDashboardData(db);
  assert.equal(data.baseline?.cutoffAt, "2026-09-21");
  assert.equal(data.games[0].historicalAmount, "1.00");
  assert.equal(data.games[0].sinceResetAmount, "2.00");
  assert.equal(data.postResetPayments.length, 1);
  assert.equal(data.postResetPayments[0].paidBy, "unknown"); // existing method does not identify payer
  assert.equal(data.postResetPayments[0].personLabel, "Test contractor");
  await pg.exec(`INSERT INTO commitments VALUES('77777777-7777-4777-8777-777777777777','${otherProject}',500,'ROBUX','APPROVED');
    INSERT INTO payments VALUES('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777',100,'Recorded',null,'2026-09-21T04:00:00Z');`);
  const shared = await getAdvertisingDashboardData(db);
  assert.equal(shared.postResetPayments.length, 2);
  assert.equal(shared.postResetPayments.find(p => p.currency === "ROBUX")?.amount, "100");
  await mapping(otherProject, otherStudio);
  assert.equal((await getProjectReportedAdvertisingCosts(otherProject, db))[0].sinceResetAmount, "2.00");
  await pg.exec("update payments set paid_at='2026-09-21T03:59:59Z'");
  assert.equal((await getAdvertisingDashboardData(db)).postResetPayments.length, 0);
});

test("payer evidence updates use optimistic concurrency and do not infer funding from method", async () => {
  const input = { paymentId: payment, paidBy: "business" as const, accountLabel: "Bluevine", evidence: "Bank export row matched by owner", notes: null, expectedUpdatedAt: null, actorLabel: "Owner" };
  await assert.rejects(savePaymentFundingDetails({ ...input, evidence: null }, db), /evidence/);
  const saved = await savePaymentFundingDetails(input, db);
  await assert.rejects(savePaymentFundingDetails(input, db), /changed/);
  const updated = await savePaymentFundingDetails({ ...input, expectedUpdatedAt: saved.updatedAt }, db);
  assert.notEqual(updated.updatedAt, saved.updatedAt);
  await assert.rejects(savePaymentFundingDetails({ ...input, expectedUpdatedAt: saved.updatedAt }, db), /changed/);
  assert.equal((await pg.query<{method:string}>("select method from payments")).rows[0].method, "Coffee's PartnerStudio Fund");
});

test("real production financial SQL and protected allocations stay unchanged after all additive writes", async () => {
  const financialSnapshot = async () => {
    const [paid] = await db.select({ amount: sql<string>`coalesce(sum(${paymentAmountUsdSql}),0)::text` }).from(payments).innerJoin(commitments, eq(payments.commitmentId, commitments.id)).where(eq(payments.status, "Recorded"));
    const [owed] = await db.select({ amount: sql<string>`coalesce(sum(${remainingCommitmentSql}),0)::text` }).from(commitments).where(and(eq(commitments.status, "APPROVED")));
    return { paid: paid.amount, owed: owed.amount, reserve: remainingReservations([{ budget: 500, paid: Number(paid.amount), approved: Number(owed.amount), planned: 0 }]), rows: (await pg.query("select row_to_json(p) as row from payments p")).rows, agreed: (await pg.query("select row_to_json(c) as row from commitments c")).rows, budgets: (await pg.query("select row_to_json(p) as row from projects p")).rows, studio: (await pg.query("select row_to_json(s) as row from studios s")).rows };
  };
  const before = await financialSnapshot();
  await imported([row("9999.99")]);
  await mapping();
  await addBaseline();
  await pg.query("insert into advertising_budgets(studio_id) values($1)", [studio]);
  await savePaymentFundingDetails({ paymentId: payment, paidBy: "unknown", accountLabel: null, evidence: null, notes: "Historical payer unverified", expectedUpdatedAt: null, actorLabel: "Owner" }, db);
  assert.deepEqual(await financialSnapshot(), before);
});

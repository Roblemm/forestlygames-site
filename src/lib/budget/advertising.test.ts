import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { commitments, payments, projects, studios } from "@/db/schema";
import { gmgPaymentProjectFilter } from "./query-helpers";
import { getGmgKpis } from "./queries/overview";
import { PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY } from "./coffee-gmg-fund";
import { paymentAmountUsdSql } from "./currency-sql";
import { remainingCommitmentSql } from "./remaining-sql";
import { remainingReservations } from "./reservations";
import { normalizeAdSpendRows, type ReportedAdSpendInput } from "./advertising";
import { getAdvertisingDashboardData, getProjectReportedAdvertisingCosts, importReportedAdSpendRows, savePaymentFundingDetails, setAdvertisingGameMapping } from "./queries/advertising";
import { getAdvertisingFinancialLedger, getAdvertisingGameFinancials } from "./queries/advertising";

const pg = new PGlite();
const db = drizzle(pg) as unknown as Db;
const studio = "a9edd140-eee2-4430-98f4-301313c6edf1", otherStudio = "ad887a50-7c3b-41da-864a-f393794f73b3";
const project = "d9f95ccb-dd01-49cc-8013-f352fc462c90", otherProject = "40348a10-8cc0-4f8a-bc16-c6d1565abc6b";
const commitment = "86591419-8fea-4e04-8274-5944c2f2bbe8", payment = "9cc48db4-1772-48d9-82d2-b654dd7791a1";
const migration = readFileSync("drizzle/0029_advertising_reconciliation.sql", "utf8");
beforeEach(async () => {
  await pg.exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
    CREATE TABLE studios(id uuid PRIMARY KEY,name text,slug text,overall_cap_amount numeric,budget_policy text DEFAULT 'hard_cap');
    CREATE TABLE projects(id uuid PRIMARY KEY,name text,owning_studio_id uuid REFERENCES studios(id),project_budget_amount numeric,counts_against_studio_cap boolean,is_overhead boolean,budget_rule text DEFAULT 'normal',status text DEFAULT 'Active',archived_at timestamptz);
    CREATE TABLE commitments(id uuid PRIMARY KEY,project_id uuid REFERENCES projects(id),amount numeric,currency text,status text,person_label text DEFAULT 'Test contractor',due_date date,notes text,public_code text);
    CREATE TABLE payments(id uuid PRIMARY KEY,commitment_id uuid REFERENCES commitments(id),amount numeric,status text,method text,paid_at timestamptz);
    CREATE TABLE budget_settings(key text,value text);
    INSERT INTO budget_settings VALUES('robux_to_usd','0.0035');
    INSERT INTO studios VALUES('${studio}','PartnerStudio','gmg',5000),('${otherStudio}','Forestly','forestly',null);
    INSERT INTO projects VALUES('${project}','Test game','${studio}',500,true,false),('${otherProject}','Other game','${otherStudio}',100,true,false);
    INSERT INTO commitments VALUES('${commitment}','${project}',200,'USD','APPROVED');
    INSERT INTO payments VALUES('${payment}','${commitment}',50,'Recorded','Coffee''s PartnerStudio Fund','2026-09-21T04:00:00Z');
  `);
  await pg.exec(migration);
  await pg.exec(readFileSync("drizzle/0030_overhead_planning.sql", "utf8"));
  await pg.exec(readFileSync("drizzle/0032_advertising_expenses.sql", "utf8"));
  await pg.exec(readFileSync("drizzle/0033_advertising_project_boundary.sql", "utf8"));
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

test("centralizing real advertising preserves paid amounts and game allocation consumption; report-only spend and other currencies stay separate", async () => {
  const adProject = "6ed9e7f3-ea10-4f07-8190-2f66d763f02d";
  await pg.query("insert into budget_settings values($1,$2)", [PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY, "Coffee's PartnerStudio Fund"]);
  const beforeKpis = await getGmgKpis(db);
  const before = await pg.query<{ paid: string }>("select sum(amount)::text paid from payments where status='Recorded'");
  await pg.query("insert into projects values($1,'Advertising',$2,null,true,true)", [adProject, studio]);
  await pg.query("insert into advertising_budgets(studio_id,expense_project_id) values($1,$2)", [studio, adProject]);
  await pg.query("update commitments set project_id=$1 where id=$2", [adProject, commitment]);
  await pg.query("insert into advertising_commitment_attributions(commitment_id,game_project_id,evidence,created_by,updated_by) values($1,$2,'Original game agreement','Owner','Owner')", [commitment, project]);
  const totals = await getAdvertisingGameFinancials(db);
  assert.equal(totals[project].adPaidUsd, 50); assert.equal(totals[project].adApprovedUsd, 150);
  assert.equal(remainingReservations([{ budget: 500, paid: totals[project].adPaidUsd, approved: totals[project].adApprovedUsd, planned: totals[project].adPlannedUsd }]), 300);
  assert.equal((await pg.query<{paid:string}>("select sum(amount)::text paid from payments where status='Recorded'")).rows[0].paid, before.rows[0].paid);
  const afterMove = await getGmgKpis(db);
  for (const field of ["remainingGameReservations", "paidAllSourcesSoFar", "coffeePaidSoFar", "approvedUnpaid", "plannedUnpaid", "budgetedGamesUsd", "leftAfterDetailedCommitments"] as const) assert.equal(afterMove?.[field], beforeKpis?.[field], field);
  await mapping(); await imported([row("1000")]); await imported([row("999")], "AllUsers"); await imported([row("500", { currency: "Ad Credit" })]);
  const after = await getAdvertisingGameFinancials(db);
  assert.equal(after[project].adPaidUsd, 50); assert.equal(after[project].adApprovedUsd, 150); assert.equal(after[project].adUntrackedUsd, 950);
  assert.equal(after[project].hasUsdReport,true);assert.equal(after[project].adReportedUsd,1000);
  assert.equal((await getGmgKpis(db))?.leftAfterDetailedCommitments, afterMove?.leftAfterDetailedCommitments);
  const flow=(await getGmgKpis(db))!.flowBreakdown;
  assert.equal(flow.reportedAds?.find(r=>r.currency==='USD'&&r.reportView==='Default')?.amount,'1000.00');
  assert.equal(flow.reportedAds?.[0].firstReportDate,'2026-09-21');
  assert.equal(flow.paid?.find(r=>r.id===commitment)?.costType,'advertising');
  assert.ok(flow.reportedAds?.every(r=>r.studioId===studio));
  await assert.rejects(pg.query("update advertising_commitment_attributions set game_project_id=$1 where commitment_id=$2", [otherProject, commitment]), /studio/);
  await assert.rejects(pg.query("update projects set owning_studio_id=$1 where id=$2", [otherStudio, project]), /studio/);
  await assert.rejects(pg.query("update projects set counts_against_studio_cap=false where id=$1", [adProject]), /cap/);
  for (const amount of ["97.70", "100.00", "100.00"]) {
    const created = await pg.query<{id:string}>("insert into commitments(id,project_id,amount,currency,status) values(gen_random_uuid(),$1,$2,'USD','PAID') returning id", [adProject, amount]);
    await pg.query("insert into payments values(gen_random_uuid(),$1,$2,'Recorded','Bluevine','2026-10-02T12:00:00Z')", [created.rows[0].id, amount]);
  }
  const ledger = await getAdvertisingFinancialLedger(db);
  assert.equal(Math.round(ledger.filter(row => !row.gameProjectId).reduce((sum,row) => sum + row.paidUsd,0) * 100), 29770);
  assert.equal(Math.round(ledger.reduce((sum,row) => sum + row.paidUsd,0) * 100), 34770);
  assert.equal((await getAdvertisingGameFinancials(db))[project].adPaidUsd, 50);
  const [capPaid] = await db.select({ paid: sql<string>`sum(${paymentAmountUsdSql})::text` }).from(payments).innerJoin(commitments, eq(commitments.id, payments.commitmentId)).innerJoin(projects, eq(projects.id, commitments.projectId)).innerJoin(studios, eq(studios.id, projects.owningStudioId)).where(and(gmgPaymentProjectFilter(), eq(payments.status, "Recorded")));
  assert.equal(Number(capPaid.paid), 347.7); // explicit Advertising project stays inside cap accounting
  const [coffeePaid] = await db.select({ paid: sql<string>`sum(${paymentAmountUsdSql})::text` }).from(payments).innerJoin(commitments, eq(commitments.id, payments.commitmentId)).innerJoin(projects, eq(projects.id, commitments.projectId)).innerJoin(studios, eq(studios.id, projects.owningStudioId)).where(and(gmgPaymentProjectFilter(), eq(payments.status, "Recorded"), eq(payments.method, "Coffee's PartnerStudio Fund")));
  assert.equal(Number(coffeePaid.paid), 50); // bank charges do not invent additional Coffee funding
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
  await pg.exec(migration);
  await pg.exec(readFileSync("drizzle/0030_overhead_planning.sql", "utf8")); // additive migration is safely repeatable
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
  await pg.exec(`INSERT INTO commitments VALUES('f76b4b01-3b70-476b-a1ca-943040b635f6','${otherProject}',500,'ROBUX','APPROVED');
    INSERT INTO payments VALUES('b31b5b18-ab13-45f3-80b4-212948caa891','f76b4b01-3b70-476b-a1ca-943040b635f6',100,'Recorded',null,'2026-09-21T04:00:00Z');`);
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

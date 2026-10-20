import assert from "node:assert/strict";
import { beforeEach, after, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { Db } from "@/db";
import { PartnerStudio_FUNDING_SETTING_KEY, getGmgFunding, normalizeFundingEdit, normalizeFundingReconciliation, runGmgFundingMutation, runGmgFundingFormAction, type FundingClient, type FundingMutation, type FundingReconciliation } from "./funding";

const pg = new PGlite(), db = drizzle(pg) as unknown as Db, client = pg as unknown as FundingClient;
const input: FundingMutation = { promisedAmount: "1590", receivedAmount: "0", fundingReceivedTotal: null, notes: "Owner confirms unreceived1590; older total not yet verified", expectedRevision: null, actorLabel: "Jath", actorUserId: "237742030980251650" };
beforeEach(async () => {
  await pg.exec(`DROP SCHEMA public CASCADE;CREATE SCHEMA public;
  CREATE TABLE budget_settings(key text PRIMARY KEY,value text NOT NULL,updated_at timestamptz DEFAULT now());
  CREATE TABLE studios(id uuid PRIMARY KEY,slug text,overall_cap_amount numeric(14,2),updated_at timestamptz DEFAULT now());
  INSERT INTO studios(id,slug,overall_cap_amount) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','gmg',11210),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','forestly',1234);
  CREATE TABLE admin_activity_log(id uuid PRIMARY KEY,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,"before" jsonb,"after" jsonb,metadata jsonb);
  CREATE TABLE payments(id text,amount numeric);INSERT INTO payments VALUES('existing',90);
  `);
});
after(() => pg.close());
const cap = async () => (await pg.query<{ overall_cap_amount: string }>("SELECT overall_cap_amount::text FROM studios WHERE slug='gmg'")).rows[0].overall_cap_amount;
const audits = async () => (await pg.query<{ count: number }>("SELECT count(*)::int AS count FROM admin_activity_log")).rows[0].count;

test("reading defaults does not create metadata, verify old funding or add the outstanding promise to the cap", async () => {
  const result = await getGmgFunding(db);
  assert.equal(result.promisedAmount, "1590.00"); assert.equal(result.receivedAmount, "0.00"); assert.equal(result.outstandingAmount, "1590.00");
  assert.equal(result.fundingReceivedTotal, null); assert.equal(result.revision, null);
  assert.equal(result.reconciliation, null);
  assert.equal((await pg.query("SELECT * FROM budget_settings")).rows.length, 0); assert.equal(await cap(), "11210.00");
});

test("strict exact-cent validation rejects malformed amounts and excess receipts without writing", async () => {
  for (const promisedAmount of ["-1", "1.001", "NaN", "1e3", "9999999999999"]) assert.throws(() => normalizeFundingEdit({ ...input, promisedAmount }));
  assert.equal(normalizeFundingEdit({ ...input, promisedAmount: "1,590.01" }).promisedAmount, "1590.01");
  await assert.rejects(runGmgFundingMutation({ ...input, receivedAmount: "1590.01" }, client), /cannot exceed/);
  await assert.rejects(runGmgFundingMutation({ ...input, receivedAmount: "100", fundingReceivedTotal: "0" }, client), /cannot be less/);
  await assert.rejects(runGmgFundingMutation({ ...input, fundingReceivedTotal: "3000", notes: "" }, client), /source note/);
  assert.equal(await audits(), 0); assert.equal(await cap(), "11210.00");
});

test("promise-only saves are audited and CAS protected, including same-value retry and unknown historical total", async () => {
  const first = await runGmgFundingMutation(input, client);
  assert.equal(first.fundingReceivedTotal, null); assert.equal(await cap(), "11210.00"); assert.equal(await audits(), 1);
  await assert.rejects(runGmgFundingMutation(input, client), /changed/);
  const second = await runGmgFundingMutation({ ...input, receivedAmount: "90", expectedRevision: first.revision }, client);
  assert.equal(second.outstandingAmount, "1500.00"); assert.notEqual(second.revision, first.revision); assert.equal(await audits(), 2);
  await assert.rejects(runGmgFundingMutation({ ...input, promisedAmount: "2000", expectedRevision: first.revision }, client), /changed/);
  assert.equal((await getGmgFunding(db)).outstandingAmount, "1500.00"); assert.equal(await cap(), "11210.00");
  assert.deepEqual((await pg.query("SELECT * FROM payments")).rows, [{ id: "existing", amount: "90" }]);
});

test("explicit funded budget updates the PartnerStudio cap and audit atomically; prior spending and unreceived promises are not subtracted or added", async () => {
  const first = await runGmgFundingMutation({ ...input, fundingReceivedTotal: "6000.56", notes: "Owner supplied agreed reset funded budget6000.56 including spent funds" }, client);
  assert.equal(first.fundingReceivedTotal, "6000.56"); assert.ok(first.fundingReceivedVerifiedAt); assert.equal(await cap(), "6000.56");
  assert.equal((await pg.query<{ cap: string }>("SELECT overall_cap_amount::text AS cap FROM studios WHERE slug='forestly'")).rows[0].cap, "1234.00");
  const before = (await pg.query<{ updated_at: string }>("SELECT updated_at::text FROM studios WHERE slug='gmg'")).rows[0].updated_at;
  await runGmgFundingMutation({ ...input, promisedAmount: "2000", fundingReceivedTotal: first.fundingReceivedTotal, expectedRevision: first.revision }, client);
  assert.equal((await pg.query<{ updated_at: string }>("SELECT updated_at::text FROM studios WHERE slug='gmg'")).rows[0].updated_at, before);
  assert.equal(await cap(), "6000.56"); assert.equal(await audits(), 2);
});

test("audit failure rolls back both metadata and cap; stale revision cannot recreate a missing setting", async () => {
  const first = await runGmgFundingMutation(input, client);
  await pg.exec("ALTER TABLE admin_activity_log ADD CONSTRAINT reject_audit CHECK(false) NOT VALID");
  await assert.rejects(runGmgFundingMutation({ ...input, fundingReceivedTotal: "3000", expectedRevision: first.revision }, client));
  assert.equal(await cap(), "11210.00"); assert.equal((await getGmgFunding(db)).revision, first.revision);
  await pg.exec("DELETE FROM budget_settings");
  await assert.rejects(runGmgFundingMutation({ ...input, expectedRevision: first.revision }, client), /changed/);
  assert.equal((await pg.query("SELECT * FROM budget_settings")).rows.length, 0);
});

test("corrupt stored JSON remains an explicit error, and exact-text revisions preserve whitespace", async () => {
  await pg.query("INSERT INTO budget_settings VALUES($1,$2,now())", [PartnerStudio_FUNDING_SETTING_KEY, "broken"]);
  await assert.rejects(getGmgFunding(db), /needs review/);
  await pg.exec("DELETE FROM budget_settings");
  const first = await runGmgFundingMutation(input, client), raw = " \n" + first.revision + "\n ";
  await pg.query("UPDATE budget_settings SET value=$1", [raw]);
  assert.equal((await getGmgFunding(db)).revision, raw);
  await assert.rejects(runGmgFundingMutation({ ...input, expectedRevision: first.revision }, client), /changed/);
  await runGmgFundingMutation({ ...input, expectedRevision: raw }, client);
});

test("action boundary authorizes before writes, returns validation errors safely and invalidates only after saving", async () => {
  const form = new FormData(); for (const [key, value] of Object.entries({ promisedAmount: "1590", receivedAmount: "0", notes: "Owner supplied", fundingReceivedTotal: "", expectedRevision: "" })) form.set(key, value);
  let saved = 0, invalidated = 0;
  const deps = { authorize: async () => ({ actorLabel: "Jath", actorUserId: "owner" }), save: async (edit: FundingMutation) => { saved++; await runGmgFundingMutation(edit, client); }, invalidate: () => { invalidated++; } };
  assert.deepEqual(await runGmgFundingFormAction(form, { ...deps, authorize: async () => { throw Error("Owner access required"); } }), { ok: false, error: "Owner access required" });
  assert.equal(saved, 0); assert.equal(invalidated, 0);
  form.set("promisedAmount", "-1"); assert.equal((await runGmgFundingFormAction(form, deps)).ok, false); assert.equal(saved, 0);
  form.set("promisedAmount", "1590"); assert.deepEqual(await runGmgFundingFormAction(form, deps), { ok: true }); assert.equal(saved, 1); assert.equal(invalidated, 1);
  assert.equal((await runGmgFundingFormAction(form, deps)).ok, false); assert.equal(invalidated, 1);
  const result = await runGmgFundingFormAction(form, { ...deps, save: async () => { throw Error("private database credentials and query"); } });
  assert.deepEqual(result, { ok: false, error: "Could not save funding. Refresh and try again." });
});

const baseline: FundingReconciliation = { previousBudget: "11210.00", unpaidPromiseAtBaseline: "1590.00", fundedBaseline: "7584.06", difference: "2035.94", asOfDate: "2026-10-20", status: "unresolved", notes: "Historical comparison of old budget and agreed funded baseline; no new debt inferred." };

test("historical reconciliation requires valid exact-cent arithmetic, date, unresolved status and bounded notes", () => {
  assert.deepEqual(normalizeFundingReconciliation(baseline), baseline);
  assert.equal(normalizeFundingReconciliation({ ...baseline, previousBudget: "11,210" }).previousBudget, "11210.00");
  for (const patch of [
    { difference: "2035.95" }, { difference: "-1" }, { fundedBaseline: "10000", difference: "0" }, { fundedBaseline: 7584.06 },
    { previousBudget: "11210.001" }, { unpaidPromiseAtBaseline: "NaN" }, { status: "resolved" },
    { asOfDate: "2026-02-29" }, { asOfDate: "2026-13-01" }, { asOfDate: "2026-1-01" }, { notes: "x".repeat(4001) }, { reviewSummary: "x".repeat(601) }, { reviewSummary: 500 },
  ]) assert.throws(() => normalizeFundingReconciliation({ ...baseline, ...patch }));
  for (const malformed of [null, [], "gap", {}]) assert.throws(() => normalizeFundingReconciliation(malformed));
});

test("older funding JSON without historical comparison decodes as null and remains usable", async () => {
  const first = await runGmgFundingMutation(input, client), old = JSON.parse(first.revision!);
  delete old.reconciliation;
  const raw = JSON.stringify(old); await pg.query("UPDATE budget_settings SET value=$1", [raw]);
  assert.equal((await getGmgFunding(db)).reconciliation, null);
  const edited = await runGmgFundingMutation({ ...input, promisedAmount: "1700", expectedRevision: raw }, client);
  assert.equal(edited.reconciliation, null); assert.equal(edited.outstandingAmount, "1700.00");
});

test("historical gap is retained verbatim when promise and funded budget change; form fields cannot replace it", async () => {
  const first = await runGmgFundingMutation(input, client), stored = JSON.parse(first.revision!);
  const original = { ...baseline, previousBudget: "11,210.00", notes: "  Original audit note remains unchanged.  ", reviewSummary:"The bonus funding receipt remains unverified." };
  stored.reconciliation = original;
  const raw = JSON.stringify(stored); await pg.query("UPDATE budget_settings SET value=$1", [raw]);
  const form = new FormData();
  for (const [key, value] of Object.entries({ promisedAmount: "1700", receivedAmount: "100", notes: "Updated current owner inputs", fundingReceivedTotal: "8000", expectedRevision: raw, reconciliation: JSON.stringify({ ...baseline, difference: "0" }) })) form.set(key, value);
  const result = await runGmgFundingFormAction(form, { authorize: async () => ({ actorLabel: "Jath", actorUserId: "owner" }), save: edit => runGmgFundingMutation(edit, client), invalidate: () => {} });
  assert.deepEqual(result, { ok: true });
  const current = await getGmgFunding(db);
  assert.equal(current.promisedAmount, "1700.00"); assert.equal(current.fundingReceivedTotal, "8000.00"); assert.equal(await cap(), "8000.00");
  assert.equal(current.reconciliation?.difference, "2035.94"); assert.equal(current.reconciliation?.unpaidPromiseAtBaseline, "1590.00"); assert.equal(current.reconciliation?.fundedBaseline, "7584.06");
  assert.deepEqual(JSON.parse(current.revision!).reconciliation, original);
  assert.equal(current.reconciliation?.reviewSummary,original.reviewSummary);
});

test("malformed stored reconciliation cannot become a silent null or permit a partial financial save", async () => {
  const first = await runGmgFundingMutation(input, client), stored = JSON.parse(first.revision!);
  for (const malformed of [{ ...baseline, difference: "0" }, { ...baseline, asOfDate: "2026-02-30" }, { ...baseline, status: "resolved" }]) {
    stored.reconciliation = malformed;
    const raw = JSON.stringify(stored); await pg.query("UPDATE budget_settings SET value=$1", [raw]);
    await assert.rejects(getGmgFunding(db), /needs review/);
    await assert.rejects(runGmgFundingMutation({ ...input, fundingReceivedTotal: "7584.06", expectedRevision: raw }, client), /needs review/);
    assert.equal(await cap(), "11210.00"); assert.equal(await audits(), 1);
    assert.equal((await pg.query<{ value: string }>("SELECT value FROM budget_settings")).rows[0].value, raw);
  }
});

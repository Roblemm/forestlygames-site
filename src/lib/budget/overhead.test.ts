import {prepareOverheadBill} from "./queries/overhead-bills";
import {upcomingOverheadBills} from "./overhead-bills";
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { Db } from "@/db";
import { forecastOverhead, normalizeOverheadSchedule, overheadHorizon, type OverheadDashboardData, type OverheadSchedule } from "./overhead";
import { getOverheadDashboardData, saveOverheadSchedule } from "./queries/overhead";

const project = "11111111-1111-4111-8111-111111111111", commitment = "22222222-2222-4222-8222-222222222222", id = "33333333-3333-4333-8333-333333333333";
const plan: OverheadSchedule = { id, projectId: project, commitmentId: commitment, name: "Codex", amount: "200.00", currency: "USD", cadence: "monthly", startsOn: "2026-01-31", endsOn: null, active: true, sourceEvidence: "Confirmed monthly subscription", notes: null, updatedAt: "2026-10-20T00:00:00Z", updatedBy: "Owner" };
const data = (extra: Partial<OverheadDashboardData> = {}): OverheadDashboardData => ({ today: "2026-02-01", projects: [], schedules: [plan], commitments: [{ id: commitment, projectId: project, projectName: "Overhead", studioName: "Forestly", label: "Codex", amount: "200.00", currency: "USD", status: "PAID", dueDate: "2026-01-31", paid: "200.00", pending: "0" }], payments: [], ...extra });

test("monthly end dates clamp without drift, respect horizons and exclude past/inactive/ended occurrences", () => {
  assert.deepEqual(forecastOverhead(data(), 3).map(row => row.dueOn), ["2026-02-28", "2026-03-31", "2026-04-30"]);
  assert.deepEqual(overheadHorizon("2026-12-31", 3), { startsOn: "2026-12-01", endsBefore: "2027-03-01" });
  assert.equal(forecastOverhead(data({ today: "2026-02-28", schedules: [{ ...plan, active: false }] }), 12).length, 0);
  assert.equal(forecastOverhead(data({ today: "2026-03-01", schedules: [{ ...plan, endsOn: "2026-02-28" }] }), 12).length, 0);
  assert.deepEqual(forecastOverhead(data({ today: "2026-02-28", schedules: [{ ...plan, cadence: "quarterly" }] }), 3).map(row => row.dueOn), ["2026-04-30"]);
  assert.equal(forecastOverhead(data({ today: "2026-02-28", schedules: [{ ...plan, cadence: "yearly" }] }), 12)[0].dueOn, "2027-01-31");
});

test("explicit paid and outstanding periods reduce forecasts once; pending remains part of outstanding", () => {
  const source = data({ commitments: [{ ...data().commitments[0], status: "APPROVED", dueDate: "2026-02-28", paid: "50", pending: "150" }], payments: [{ id: "payment", commitmentId: commitment, projectId: project, projectName: "Overhead", studioName: "Forestly", label: "Codex", amount: "50", currency: "USD", paidOn: "2026-02-03", method: "Card" }] });
  const rows = forecastOverhead(source, 3);
  assert.equal(rows[0].coveredByPayments, 50); assert.equal(rows[0].coveredByOpenCommitment, 150); assert.equal(rows[0].forecast, 0);
  assert.equal(rows[1].forecast, 200);
  const paidOnly = forecastOverhead({ ...source, commitments: [{ ...source.commitments[0], status: "PAID" }], payments: [{ ...source.payments[0], amount: "200" }] }, 1);
  assert.equal(paidOnly[0].forecast, 0);
  assert.equal(forecastOverhead({ ...source, payments: [{ ...source.payments[0], commitmentId: "different" }] }, 1)[0].coveredByPayments, 0);
  assert.equal(forecastOverhead({ ...source, payments: [{ ...source.payments[0], currency: "ROBUX" }] }, 1)[0].coveredByPayments, 0);
  assert.equal(forecastOverhead({ ...source, commitments: [{ ...source.commitments[0], dueDate: null }] }, 1)[0].needsReview, true);
  assert.equal(forecastOverhead({ ...source, commitments: [{ ...source.commitments[0], dueDate: null }] }, 1)[0].forecast, null);
  assert.match(forecastOverhead({ ...source, commitments: [{ ...source.commitments[0], dueDate: null }] }, 1)[0].blockedReason!, /due date/);
  assert.equal(forecastOverhead({ ...source, commitments: [{ ...source.commitments[0], status: "PAID", dueDate: null }] }, 1)[0].forecast, 150);
});

test("strict schedule validation retains native units and rejects invalid dates/evidence/amounts", () => {
  assert.equal(normalizeOverheadSchedule({ ...plan, currency: "ROBUX", amount: "500" }).amount, "500.00");
  for (const startsOn of ["2026-02-30", "bad"]) assert.throws(() => normalizeOverheadSchedule({ ...plan, startsOn }));
  for (const amount of ["-1", "0", "1.005", "1e2"]) assert.throws(() => normalizeOverheadSchedule({ ...plan, amount }));
  assert.throws(() => normalizeOverheadSchedule({ ...plan, sourceEvidence: " " }));
  assert.throws(() => normalizeOverheadSchedule({ ...plan, endsOn: "2025-12-01" }));
});

const pg = new PGlite(), db = drizzle(pg) as unknown as Db;
beforeEach(async () => {
  await pg.exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
    CREATE TABLE studios(id uuid PRIMARY KEY,name text);
    CREATE TABLE projects(id uuid PRIMARY KEY,owning_studio_id uuid REFERENCES studios(id),name text,is_overhead boolean,archived_at timestamptz,project_budget_amount numeric);
    CREATE TABLE commitments(id uuid PRIMARY KEY,project_id uuid REFERENCES projects(id),person_label text,amount numeric,currency text,status text,due_date date,notes text);
    CREATE TABLE payments(id uuid PRIMARY KEY,commitment_id uuid REFERENCES commitments(id),amount numeric,status text,paid_at timestamptz,method text);
    CREATE TABLE advertising_budgets(expense_project_id uuid);
    INSERT INTO studios VALUES('${id}','Forestly'); INSERT INTO projects VALUES('${project}','${id}','Overhead',true,null,null);
    INSERT INTO commitments VALUES('${commitment}','${project}','Codex',200,'USD','PAID','2026-10-15',null);
    INSERT INTO payments VALUES('${id}','${commitment}',200,'Recorded','2026-10-15T12:00:00Z','Bluevine');`);
  await pg.exec(readFileSync("drizzle/0030_overhead_planning.sql", "utf8"));
});
after(() => pg.close());

test("saving/editing plans is additive, rejects duplicate active plans and stale writes, and leaves actual budget records untouched", async () => {
  const before = JSON.stringify((await pg.query("select p.amount,c.amount as commitment_amount,j.project_budget_amount from payments p cross join commitments c cross join projects j")).rows);
  const save = { ...plan, expectedUpdatedAt: null, actorLabel: "Owner" };
  const created = await saveOverheadSchedule(save, db);
  await assert.rejects(saveOverheadSchedule({ ...save, id: "44444444-4444-4444-8444-444444444444" }, db), /already|existing/);
  const updated = await saveOverheadSchedule({ ...save, expectedUpdatedAt: created.updatedAt, active: false }, db);
  assert.notEqual(updated.updatedAt, created.updatedAt);
  await assert.rejects(saveOverheadSchedule({ ...save, expectedUpdatedAt: created.updatedAt }, db), /changed/);
  const dashboard = await getOverheadDashboardData(db);
  assert.equal(dashboard.schedules[0].active, false); assert.equal(dashboard.payments[0].amount, "200"); assert.equal(dashboard.commitments[0].paid, "200");
  assert.equal(JSON.stringify((await pg.query("select p.amount,c.amount as commitment_amount,j.project_budget_amount from payments p cross join commitments c cross join projects j")).rows), before);
});

test("schedule links must point to an active Overhead project in the same native currency", async () => {
  await assert.rejects(saveOverheadSchedule({ ...plan, currency: "ROBUX", expectedUpdatedAt: null, actorLabel: "Owner" }, db), /currency/);
  await pg.exec("update projects set is_overhead=false");
  await assert.rejects(saveOverheadSchedule({ ...plan, expectedUpdatedAt: null, actorLabel: "Owner" }, db), /Overhead/);
});

test("configured Advertising expense buckets are excluded from management Overhead and recurring plans", async () => {
  await pg.query("insert into advertising_budgets values($1)", [project]);
  const dashboard = await getOverheadDashboardData(db);
  assert.equal(dashboard.projects.length, 0); assert.equal(dashboard.commitments.length, 0); assert.equal(dashboard.payments.length, 0);
  await assert.rejects(saveOverheadSchedule({ ...plan, expectedUpdatedAt: null, actorLabel: "Owner" }, db), /Overhead/);
});

test('preparing an occurrence is idempotent, preserves cash records and replaces the exact estimate',async()=>{
 await pg.exec("ALTER TABLE commitments ADD COLUMN public_code text UNIQUE,ADD COLUMN agreement_needs_review boolean,ADD COLUMN is_locked boolean;CREATE TABLE admin_activity_log(id uuid PRIMARY KEY,actor_label text,event_type text,summary text,target_type text,target_id text,project_id uuid,after jsonb,metadata jsonb);");
 const created=await saveOverheadSchedule({...plan,startsOn:'2026-10-15',expectedUpdatedAt:null,actorLabel:'Owner'},db);
 assert.ok(created.updatedAt);const first=await prepareOverheadBill(id,'2026-11-15','Owner',db),again=await prepareOverheadBill(id,'2026-11-15','Owner',db);assert.deepEqual(first,again);
 const bill=(await pg.query<{status:string;amount:string}>('SELECT * FROM commitments WHERE id=$1',[first.id])).rows[0];assert.equal(bill.status,'PLANNED');assert.equal(Number(bill.amount),200);assert.equal((await pg.query<{n:number}>('SELECT count(*)::int n FROM admin_activity_log')).rows[0].n,1);
 const rows=upcomingOverheadBills(await getOverheadDashboardData(db));assert.equal(rows.filter(r=>r.dueDate==='2026-11-15').length,0);assert.equal((await pg.query<{total:string}>('SELECT sum(amount)::text total FROM payments')).rows[0].total,'200');
 await assert.rejects(prepareOverheadBill(id,'2040-01-01','Owner',db),/no longer|covered/);
});

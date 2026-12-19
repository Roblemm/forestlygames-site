import assert from "node:assert/strict";
import { test, beforeEach, after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "@neondatabase/serverless";
import { randomUUID } from "node:crypto";
import {
  runPaymentMutation,
  paymentVersion,
  type PaymentMutation,
} from "./payment-mutations";
import { parseAmount, lineBalance } from "./money";

const pg = new PGlite();
const projectId = "85c6b02c-90c1-459c-823b-3bc6682195e9",
  commitmentId = "ea3051b8-06d1-45a8-aff1-ceeeeec35cf8";
const client = {
  query: async (text: string, params?: unknown[]) => pg.query(text, params),
} as unknown as Pick<PoolClient, "query">;
beforeEach(async () => {
  await pg.exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;
 CREATE TABLE projects(id uuid PRIMARY KEY,name text,project_budget_amount numeric,robux_budget_alloc numeric);
 CREATE TABLE studios(overall_cap_amount numeric);
 CREATE TABLE commitments(id uuid PRIMARY KEY,project_id uuid,person_label text,currency text default 'USD',amount numeric(14,2),status text,updated_at timestamptz DEFAULT now());
 CREATE TABLE payments(id uuid PRIMARY KEY,commitment_id uuid,amount numeric(14,2),paid_at timestamptz,method text,reference text,notes text,status text);
 CREATE UNIQUE INDEX pending_once ON payments(commitment_id) WHERE status='Pending';
 CREATE TABLE project_activity_log(project_id uuid,event_type text,summary text,actor_label text,before jsonb,after jsonb,metadata jsonb);
 CREATE TABLE admin_activity_log(id uuid PRIMARY KEY,project_id uuid,project_name text,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,before jsonb,after jsonb,metadata jsonb);
 INSERT INTO projects(id,name,project_budget_amount) VALUES('${projectId}','Test',100);
 INSERT INTO commitments(id,project_id,person_label,amount,status) VALUES('${commitmentId}','${projectId}','Builder',100,'APPROVED');`);
  await pg.exec(`CREATE TABLE payment_requests(id uuid primary key,commitment_id uuid,payload jsonb);
    ALTER TABLE payments ADD CHECK(amount>0); ALTER TABLE commitments ADD CHECK(amount>=0); ALTER TABLE commitments ADD CHECK(status IN ('APPROVED','PLANNED','PAID','CANCELLED')); ALTER TABLE projects ADD CHECK(project_budget_amount>=0);`);
});
after(() => pg.close());
function request(amount = "40.00"): PaymentMutation {
  return {
    kind: "create",
    paymentId: randomUUID(),
    projectId,
    commitmentId,
    actorLabel: "Test",
    actorUserId: null,
    expectedRemaining: 100,
    values: {
      amount,
      paidAt: "2026-09-08T12:00:00.000Z",
      method: null,
      reference: null,
      notes: null,
      status: "Recorded",
    },
  };
}
const rows = async (table: string) =>
  (await pg.query("SELECT * FROM " + table)).rows as Record<string, unknown>[];

test("Robux partial and final payments stay native and derive paid status correctly", async () => {
  await pg.exec("UPDATE commitments SET currency='ROBUX',amount=500");
  await runPaymentMutation({ ...request("100.00"), expectedRemaining: 500 }, client);
  assert.equal((await rows("payments"))[0].amount, "100.00");
  assert.equal((await rows("commitments"))[0].status, "APPROVED");
  await runPaymentMutation({ ...request("400.00"), expectedRemaining: 400 }, client);
  assert.equal((await rows("commitments"))[0].status, "PAID");
  assert.equal((await rows("payments")).reduce((sum, row) => sum + Number(row.amount), 0), 500);
});
test("reject malformed/negative amounts and preserve exact cents", () => {
  for (const v of [
    "-50",
    "50oops",
    "1,2,3",
    "50.999",
    "NaN",
    "Infinity",
    "1e3",
    "",
  ])
    assert.throws(() => parseAmount(v));
  assert.throws(() => parseAmount("0", true));
  assert.equal(parseAmount("1,250.05"), "1250.05");
  assert.equal(parseAmount("0"), "0.00");
});
test("overpayment is separate from another approved balance", () => {
  assert.deepEqual(lineBalance("50", "105", "PAID"), {
    approved: 0,
    planned: 0,
    excess: 5500,
  });
  assert.equal(lineBalance("100", "0", "APPROVED").approved, 10000);
  assert.equal(lineBalance("50", "0", "PLANNED").approved, 0);
});
test("retry records once and audits once", async () => {
  const r = request();
  await runPaymentMutation(r, client);
  await runPaymentMutation(r, client);
  assert.equal((await rows("payments")).length, 1);
  assert.equal((await rows("project_activity_log")).length, 1);
});
test("a second stale submission cannot create an accidental overpayment", async () => {
  await runPaymentMutation(request("100"), client);
  await assert.rejects(
    runPaymentMutation(request("100"), client),
    /balance changed/,
  );
  assert.equal((await rows("payments")).length, 1);
  assert.equal((await rows("commitments"))[0].status, "PAID");
});
test("wrong project changes nothing", async () => {
  await assert.rejects(
    runPaymentMutation({ ...request(), projectId: randomUUID() }, client),
    /belong/,
  );
  assert.equal((await rows("payments")).length, 0);
});
test("pending is not paid and must be confirmed explicitly", async () => {
  const r = request();
  r.values!.status = "Pending";
  await runPaymentMutation(r, client);
  assert.equal((await rows("commitments"))[0].status, "APPROVED");
  await assert.rejects(
    runPaymentMutation(request(), client),
    /pending payment/,
  );
  const old = (await rows("payments"))[0];
  await runPaymentMutation(
    {
      ...r,
      kind: "update",
      expected: paymentVersion({ ...r.values!, amount: String(old.amount) }),
      values: { ...r.values!, status: "Recorded" },
    },
    client,
  );
  assert.equal((await rows("payments")).length, 1);
});
test("editing an older payment preserves separate pending payout", async () => {
  const r = request();
  await runPaymentMutation(r, client);
  const pending = request("20");
  pending.values!.status = "Pending";
  pending.expectedRemaining = 60;
  await runPaymentMutation(pending, client);
  await runPaymentMutation(
    {
      ...r,
      kind: "update",
      expected: paymentVersion(r.values!),
      values: { ...r.values!, notes: "Corrected note" },
    },
    client,
  );
  assert.equal(
    (await rows("payments")).filter((row) => row.status === "Pending").length,
    1,
  );
});
test("stale edit fails without changing saved data", async () => {
  const r = request();
  await runPaymentMutation(r, client);
  await assert.rejects(
    runPaymentMutation(
      {
        ...r,
        kind: "update",
        expected: "stale",
        values: { ...r.values!, amount: "50" },
      },
      client,
    ),
    /changed since/,
  );
  assert.equal((await rows("payments"))[0].amount, "40.00");
});
test("audit failure rolls back payment and commitment status", async () => {
  await pg.exec(
    "ALTER TABLE project_activity_log ADD CONSTRAINT fail_audit CHECK(false)",
  );
  await assert.rejects(runPaymentMutation(request("100"), client));
  assert.equal((await rows("payments")).length, 0);
  assert.equal((await rows("commitments"))[0].status, "APPROVED");
});
test("real explained excess stays recorded without reducing other obligations", async () => {
  const r = request("155");
  r.values!.notes = "Approved bonus recorded before agreement correction";
  await runPaymentMutation(r, client);
  assert.equal((await rows("payments"))[0].amount, "155.00");
});
test("database rejects invalid amounts even outside application", async () => {
  await assert.rejects(pg.query("UPDATE commitments SET amount=-5"));
  await assert.rejects(
    pg.query("UPDATE projects SET project_budget_amount=-5"),
  );
  await assert.rejects(pg.query("UPDATE commitments SET status='typo'"));
});
test("cancelled agreement cannot receive a new payment", async () => {
  await pg.query("UPDATE commitments SET status='CANCELLED'");
  await assert.rejects(runPaymentMutation(request(), client), /Approve/);
});


test("MCP uses existing audit ledger without payment_requests; binds operation, target and currency", async () => {
  await pg.exec("DROP TABLE payment_requests");
  const r = request(); r.requestKey = randomUUID(); r.auditRequest = { operation: "create", paymentId: r.paymentId, reason: "Owner requested record", values: { ...r.values } }; r.expectedCurrency = "USD";
  assert.equal((await runPaymentMutation(r,client))?.replayed,false);
  assert.equal((await runPaymentMutation(r,client))?.replayed,true);
  await assert.rejects(runPaymentMutation({...r,auditRequest:{...r.auditRequest,paymentId:randomUUID()}},client),/different operation/);
  await assert.rejects(runPaymentMutation({...r,paymentId:randomUUID(),requestKey:randomUUID(),expectedCurrency:"Robux"},client),/currency changed/);
  assert.equal((await rows("payments")).length,1);
  assert.equal((await rows("admin_activity_log")).length,1);
});
test("MCP audit failure rolls back and identical payment with stale version cannot bypass checks", async () => {
  await pg.exec("DROP TABLE payment_requests");
  const r=request(); r.requestKey=randomUUID(); r.auditRequest={id:r.requestKey}; r.expectedCurrency="USD";
  await runPaymentMutation(r,client);
  await assert.rejects(runPaymentMutation({...r,kind:"update",requestKey:randomUUID(),auditRequest:{id:randomUUID()},expected:"stale"},client),/changed since/);
  await pg.exec("ALTER TABLE admin_activity_log ADD CONSTRAINT fail_new CHECK(summary='existing') NOT VALID");
  await assert.rejects(runPaymentMutation({...r,kind:"update",requestKey:randomUUID(),auditRequest:{id:randomUUID()},expected:paymentVersion(r.values!),values:{...r.values!,amount:"100.00"}},client));
  assert.equal((await rows("payments"))[0].amount,"40.00");
  assert.equal((await rows("commitments"))[0].status,"APPROVED");
});

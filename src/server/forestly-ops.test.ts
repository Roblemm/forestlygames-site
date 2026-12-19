import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { neonConfig } from "@neondatabase/serverless";
import { getOpsExpenses, listOpsPayments, listOpsProjects, updateOpsProject } from "./forestly-ops";

const pg = new PGlite();
const savedFetch = neonConfig.fetchFunction;
const oldUrl = process.env.DATABASE_URL;
const p = "5c2ffa1a-fc98-4ffb-aa5f-afe3d2433158", c = "4a4c6af2-da64-43cc-afe4-e65dcc9c5d00";
before(async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
  await pg.exec(`
    create table studios(id uuid primary key,name text);
    create table projects(id uuid primary key,owning_studio_id uuid,name text,status text,project_lead text,target_deadline date,actual_release_date date,priority text,last_update text,notes text,internal_notes text,updated_at timestamptz,archived_at timestamptz,is_overhead boolean,start_date date,funding_source_id uuid,project_budget_amount numeric,robux_budget_alloc numeric);
    create table commitments(id uuid primary key,project_id uuid,person_label text,currency text,status text);
    create table payments(id uuid primary key,commitment_id uuid,amount numeric,status text,paid_at timestamptz,method text,reference text,notes text);
    create table admin_activity_log(id uuid primary key,project_id uuid,project_name text,actor_label text,actor_user_id text,event_type text,summary text check(summary<>'force rollback'),target_type text,target_id text,before jsonb,after jsonb,metadata jsonb);
    create table project_activity_log(id uuid default gen_random_uuid() primary key,project_id uuid,event_type text,summary text,actor_label text,before jsonb,after jsonb,metadata jsonb);
    insert into studios values('${p}','Studio');
    insert into projects(id,owning_studio_id,name,status,priority,updated_at) values('${p}','${p}','Game','Active','normal','2026-09-01');
    insert into commitments values('${c}','${p}','Developer','USD','CANCELLED'),('bee3bdff-212a-4e5a-9021-33f61ebcb400','${p}','Builder','Robux','APPROVED');
    insert into payments(id,commitment_id,amount,status,paid_at) values
      ('07bd116d-06bf-4057-bd55-b76a9a653211','${c}',10.25,'Recorded','2026-09-01'),
      ('da5ccb04-fed0-41ca-83a8-447ddfb8d399','${c}',20,'Pending','2026-09-02'),
      ('e7892b9a-df5a-4397-ba8d-da1dc3158c18','bee3bdff-212a-4e5a-9021-33f61ebcb400',500,'Recorded','2026-09-03'),
      ('c18e1c21-a2e5-4eff-8ad3-80b11bbef568','${c}',999,'Recorded','2026-10-01');
  `);
  neonConfig.fetchFunction = async (_url: unknown, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body));
    const result = await pg.query(request.query, request.params);
    return Response.json({ fields: result.fields, rows: result.rows.map(row => result.fields.map(field => {
      const value = (row as Record<string, unknown>)[field.name];
      if (value == null) return null;
      if (field.dataTypeID === 3802) return JSON.stringify(value);
      if (value instanceof Date) return value.toISOString();
      return String(value);
    })), rowCount: result.affectedRows ?? result.rows.length });
  };
});
after(async () => { neonConfig.fetchFunction = savedFetch; if (oldUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = oldUrl; await pg.close(); });

test("expense summary preserves currency/status, cancelled payment evidence and exclusive dates", async () => {
  const result = await getOpsExpenses({ start: "2026-09-01", end: "2026-10-01" });
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows.find(r => r.currency === "USD" && r.paymentStatus === "Recorded")?.amount, "10.25");
  assert.equal(result.rows.find(r => r.currency === "Robux")?.amount, "500");
  const first = await listOpsPayments({ start: "2026-09-01", end: "2026-10-01", limit: 2 });
  const next = await listOpsPayments({ start: "2026-09-01", end: "2026-10-01", limit: 2, afterId: first.nextAfterId });
  assert.equal(first.payments.length + next.payments.length, 3);
  assert.equal(next.hasMore, false);
});
test("project writes are audited, retry-safe, optimistic and atomic on audit failure", async () => {
  const current = (await listOpsProjects({ projectId: p })).projects[0];
  const input = { projectId: p, requestId: "ab4d7eb6-e943-4f3d-90a9-64a151f779ff", expectedUpdatedAt: current.updatedAt, reason: "Owner requested deadline", patch: { projectLead: "Owner", targetDeadline: "2026-09-20" } };
  assert.equal((await updateOpsProject(input)).replayed, false);
  assert.equal((await updateOpsProject(input)).replayed, true);
  await assert.rejects(updateOpsProject({ ...input, patch: { projectLead: "Someone else" } }), /different operation/);
  await assert.rejects(updateOpsProject({ ...input, requestId: "4c23f8ab-9d4f-488d-b353-6764fbc2d2ca" }), /Project changed/);
  const updated = (await listOpsProjects({ projectId: p })).projects[0];
  await assert.rejects(updateOpsProject({ ...input, requestId: "63182ef9-1eae-464d-9536-b558df1fbf02", expectedUpdatedAt: updated.updatedAt, reason: "force rollback", patch: { projectLead: "Must not persist" } }));
  assert.equal((await listOpsProjects({ projectId: p })).projects[0].project_lead, "Owner");
  assert.equal((await pg.query<{ count: number }>('select count(*)::int as count from admin_activity_log')).rows[0].count, 1);
  assert.equal((await pg.query<{ count: number }>('select count(*)::int as count from project_activity_log')).rows[0].count, 1);
  await assert.rejects(updateOpsProject({ ...input, patch: { amount: "100" } }));
});

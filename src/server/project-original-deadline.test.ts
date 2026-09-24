import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("original deadline backfill follows history order and the database preserves it", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`
      CREATE TABLE projects(id uuid PRIMARY KEY, target_deadline date, actual_release_date date);
      CREATE TABLE project_activity_log(id uuid, project_id uuid, created_at timestamptz, "before" jsonb, "after" jsonb);
      CREATE TABLE admin_activity_log(id uuid, project_id uuid, target_type text, target_id text, event_type text, created_at timestamptz, "before" jsonb, "after" jsonb);
      INSERT INTO projects VALUES ('00000000-0000-4000-8000-000000000001','2026-12-01',null), ('00000000-0000-4000-8000-000000000002','2026-11-01',null), ('00000000-0000-4000-8000-000000000003',null,null);
      INSERT INTO project_activity_log VALUES ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000001','2026-01-01','{"targetDeadline":"2026-09-01"}','{"targetDeadline":"2026-08-01"}');
      INSERT INTO admin_activity_log VALUES ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','project',null,'project_updated','2025-12-01','{"target_deadline":"2026-10-01"}','{"target_deadline":"2026-09-01"}');
      INSERT INTO project_activity_log VALUES ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000001','2025-11-01','{"targetDeadline":"2025-02-30"}','{}');
    `);
    await pg.exec(readFileSync(new URL('../../drizzle/0023_project_original_deadline.sql', import.meta.url),'utf8'));
    const read = async (suffix: number) => (await pg.query<{original:string|null,target:string|null}>("select original_deadline::text as original,target_deadline::text as target from projects where id=$1", [`00000000-0000-4000-8000-${String(suffix).padStart(12,'0')}`])).rows[0];
    assert.equal((await read(1)).original,'2026-10-01'); // First observed, not earliest date value.
    assert.equal((await read(2)).original,'2026-11-01'); // No history: current target.
    assert.equal((await read(3)).original,null);
    await pg.exec("update projects set target_deadline='2027-01-01',actual_release_date='2027-01-02' where id='00000000-0000-4000-8000-000000000001'");
    assert.equal((await read(1)).original,'2026-10-01');
    await assert.rejects(pg.exec("update projects set original_deadline=null where id='00000000-0000-4000-8000-000000000001'"),/immutable/);
    await assert.rejects(pg.exec("update projects set original_deadline='2027-01-01' where id='00000000-0000-4000-8000-000000000001'"),/immutable/);
    await pg.exec("update projects set target_deadline='2026-11-15' where id='00000000-0000-4000-8000-000000000003'");
    assert.equal((await read(3)).original,'2026-11-15');
    await pg.exec("insert into projects(id,target_deadline) values ('00000000-0000-4000-8000-000000000004','2026-12-15')");
    assert.equal((await read(4)).original,'2026-12-15');
  } finally { await pg.close(); }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { neonConfig } from "@neondatabase/serverless";
import { changeOpsGroupRole } from "./roblox-role-actions";

test("role preview, intent audit, replay and uncertain outcomes preserve unrelated roles", async () => {
  const pg = new PGlite(), savedFetch = globalThis.fetch, savedNeon = neonConfig.fetchFunction;
  const oldUrl = process.env.DATABASE_URL, oldKey = process.env.ROBLOX_ANALYTICS_API_KEY;
  process.env.DATABASE_URL = "postgresql://test:test@localhost/test"; process.env.ROBLOX_ANALYTICS_API_KEY = "test";
  await pg.exec("create table admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,before jsonb,after jsonb,metadata jsonb)");
  let roles = ["groups/7027091/roles/1"], writes = 0, fail = false;
  neonConfig.fetchFunction = async (_url: unknown, init?: RequestInit) => {
    const a = JSON.parse(String(init?.body)), r = await pg.query(a.query, a.params);
    return Response.json({ fields: r.fields, rows: r.rows.map(row => r.fields.map(f => {
      const value = (row as Record<string, unknown>)[f.name];
      return value == null ? null : f.dataTypeID === 3802 ? JSON.stringify(value) : String(value);
    })), rowCount: r.rows.length });
  };
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(String(url)).hostname, "apis.roblox.com");
    if (init?.method === "POST") { writes++; if (fail) throw new Error("Simulated timeout"); roles = [...roles, "groups/7027091/roles/2"]; return Response.json({ user: "users/123", roles }); }
    if (String(url).includes("/memberships?")) return Response.json({ groupMemberships: [{ user: "users/123", roles }] });
    return Response.json({ path: "groups/7027091/roles/2", displayName: "Developer", rank: 10 });
  };
  const input = { groupId: "7027091", userId: "123", roleId: "2", action: "assign", expectedRoles: [...roles], requestId: "00000000-0000-4000-8000-000000000051", reason: "Owner requested developer role", dryRun: true };
  try {
    await changeOpsGroupRole(input); assert.equal(writes, 0); assert.equal((await pg.query("select * from admin_activity_log")).rows.length, 0);
    await assert.rejects(changeOpsGroupRole({ ...input, expectedRoles: [] }), /roles changed/);
    await changeOpsGroupRole({ ...input, dryRun: false }); assert.equal(writes, 1); assert.equal(roles.length, 2);
    const replay = await changeOpsGroupRole({ ...input, dryRun: false }); assert.equal(replay.state, "complete"); assert.equal(writes, 1);
    await assert.rejects(changeOpsGroupRole({ ...input, dryRun: false, reason: "Different request payload" }), /different operation/);
    fail = true;
    const removal = { ...input, dryRun: false, action: "unassign", expectedRoles: [...roles], requestId: "00000000-0000-4000-8000-000000000052" };
    await assert.rejects(changeOpsGroupRole(removal), /uncertain/);
    assert.equal((await changeOpsGroupRole(removal)).state, "uncertain"); assert.equal(writes, 2);
  } finally {
    globalThis.fetch = savedFetch; neonConfig.fetchFunction = savedNeon;
    if (oldUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.ROBLOX_ANALYTICS_API_KEY; else process.env.ROBLOX_ANALYTICS_API_KEY = oldKey;
    await pg.close();
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import scheduler from "../src/index";

test("scheduler runs continuously without an expiry and respects the disable flag", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(null, { status: 200 }); };
  const env = { ARCHIVE_SYNC_URL: "https://www.forestlygames.com/api/cron/discord-archive-sync", CRON_SECRET: "test" };
  const event = {} as ScheduledController;
  try {
    await scheduler.scheduled(event, env);
    assert.equal(calls, 0);
    await scheduler.scheduled(event, { ...env, ARCHIVE_SCHEDULER_ENABLED: "true" });
    assert.equal(calls, 1);
    // Stale deployed pilot bindings must never stop continuous operation.
    const legacyEnv = { ...env, ARCHIVE_SCHEDULER_ENABLED: "true", ARCHIVE_SCHEDULER_STOP_AT: "2000-01-01T00:00:00Z" };
    await scheduler.scheduled(event, legacyEnv);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = original; }
});

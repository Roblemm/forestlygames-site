import assert from "node:assert/strict";
import { test } from "node:test";
import scheduler from "../src/index";

test("pilot requires an expiry and stops without network access when disabled or expired", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response(null, { status: 200 }); };
  const env = { ARCHIVE_SYNC_URL: "https://www.forestlygames.com/api/cron/discord-archive-sync", CRON_SECRET: "test" };
  const event = {} as ScheduledController;
  try {
    await scheduler.scheduled(event, env);
    await assert.rejects(scheduler.scheduled(event, { ...env, ARCHIVE_SCHEDULER_ENABLED: "true" }), /stop timestamp/);
    await scheduler.scheduled(event, { ...env, ARCHIVE_SCHEDULER_ENABLED: "true", ARCHIVE_SCHEDULER_STOP_AT: "2000-01-01T00:00:00Z" });
    assert.equal(calls, 0);
    await scheduler.scheduled(event, { ...env, ARCHIVE_SCHEDULER_ENABLED: "true", ARCHIVE_SCHEDULER_STOP_AT: new Date(Date.now() + 60_000).toISOString() });
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

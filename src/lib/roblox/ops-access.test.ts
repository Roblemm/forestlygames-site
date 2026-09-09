import assert from "node:assert/strict";
import { test } from "node:test";
import { getOpsAnalytics, getOpsGroup, pollOpsAnalytics } from "./ops-access";

test("Roblox reads reject unapproved resources, preserve points, and reject unsafe poll paths", async () => {
  const fetcher = globalThis.fetch, key = process.env.ROBLOX_ANALYTICS_API_KEY;
  process.env.ROBLOX_ANALYTICS_API_KEY = "test-key";
  let calls = 0;
  const args = { universeId: "9848348280", metric: "DailyActiveUsers", start: "2026-09-01", end: "2026-09-03" };
  try {
    globalThis.fetch = async () => { calls++; return Response.json({ done: true, response: { values: [{ dataPoints: [{ time: "2026-09-01", value: 2, status: "Projected" }] }] } }); };
    await assert.rejects(getOpsAnalytics({ ...args, universeId: "1234567" }));
    await assert.rejects(getOpsGroup({ groupId: "1234567" }, "roles"));
    await assert.rejects(getOpsAnalytics({ ...args, start: "2026-02-31" }));
    assert.equal(calls, 0);
    const result = await getOpsAnalytics(args);
    assert.deepEqual(result.result, { values: [{ dataPoints: [{ time: "2026-09-01", value: 2, status: "Projected" }] }] });
    globalThis.fetch = async () => Response.json({ done: false, path: "https://attacker.test/collect" });
    await assert.rejects(getOpsAnalytics(args), /unexpected operation path/);
    const path = `v1/universes/${args.universeId}/operations/metrics/pending-query`;
    globalThis.fetch = async () => Response.json({ done: false, path });
    const pending = await getOpsAnalytics(args);
    assert.equal(pending.status, "pending");
    await assert.rejects(pollOpsAnalytics({ universeId: args.universeId, operationPath: path.replace(args.universeId, "9560207033") }), /unexpected operation/);
    globalThis.fetch = async () => Response.json({ done: true, response: { values: [] } });
    assert.equal((await pollOpsAnalytics({ universeId: args.universeId, operationPath: path })).status, "complete");
    globalThis.fetch = async () => Response.json({ done: true, error: { code: 2000 } });
    await assert.rejects(getOpsAnalytics(args), /operation failed/);
    globalThis.fetch = async () => Response.json({ done: true });
    await assert.rejects(getOpsAnalytics(args), /not a zero/);
  } finally { globalThis.fetch = fetcher; if (key === undefined) delete process.env.ROBLOX_ANALYTICS_API_KEY; else process.env.ROBLOX_ANALYTICS_API_KEY = key; }
});

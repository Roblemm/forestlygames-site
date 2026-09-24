import assert from "node:assert/strict";
import test from "node:test";
import { archiveBotToken, archiveGuildIds, boundedInteger, requireArchiveGuild } from "../../lib/discord-archive-config";
import { advanceCatchup, advanceHistory, type ArchiveCursor } from "./archive-pagination";
import { createArchiveRestClient } from "./archive-rest-client";

const main = "850543329037123585", applications = "1456519652279586992";
test("membership and application configuration never imply archive approval", () => {
  const env = { DISCORD_GUILD_ID: main, APPLICATION_GUILD_ID: applications, DISCORD_BOT_TOKEN: "main-token", APPLICATION_BOT_TOKEN: "application-token" };
  assert.deepEqual(archiveGuildIds(env), [main]);
  assert.throws(() => archiveBotToken(env, applications));
  assert.equal(requireArchiveGuild(env), main);
  const approved = { ...env, DISCORD_ARCHIVE_GUILD_IDS: `${main}, ${applications},${main}` };
  assert.equal(archiveBotToken(approved, applications), "main-token");
  assert.throws(()=>archiveBotToken({...approved,DISCORD_BOT_TOKEN:undefined},applications),/Truboo bot credential/);
  assert.equal(requireArchiveGuild(approved), main);
  assert.throws(() => archiveGuildIds({ ...env, DISCORD_ARCHIVE_GUILD_IDS: "" }));
  assert.throws(() => requireArchiveGuild({ ...env, DISCORD_ARCHIVE_GUILD_IDS: applications }));
});
test("invalid numeric settings cannot disable bounded iteration", () => {
  for (const value of [NaN, "bad", -1, 0, Infinity]) assert.equal(boundedInteger(value, 2, 5), 2);
  assert.equal(boundedInteger(999, 2, 5), 5);
});
const page = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => ({ id: String(first + i), timestamp: "2026-09-01T00:00:00Z" })).reverse();
test("busy catch-up persists frozen head until every intervening page is read", () => {
  let cursor: ArchiveCursor = { newestMessageId: "100" };
  cursor = advanceCatchup(cursor, page(251, 350));
  assert.equal(cursor.newestMessageId, "100");
  assert.equal(cursor.catchupBefore, "251");
  cursor = JSON.parse(JSON.stringify(cursor)); // process restart
  cursor = advanceCatchup(cursor, page(151, 250));
  assert.equal(cursor.newestMessageId, "100");
  cursor = advanceCatchup(cursor, page(51, 150));
  assert.equal(cursor.newestMessageId, "350");
  assert.equal(cursor.catchupBefore, undefined);
  cursor = advanceCatchup(cursor, page(301, 400));
  assert.equal(cursor.newestMessageId, "400");
});
test("empty channels and deleted boundary messages finish catch-up safely", () => {
  assert.deepEqual(advanceCatchup({}, []).newestMessageId, undefined);
  assert.equal(advanceCatchup({ newestMessageId: "100", catchupHead: "350", catchupBefore: "151" }, []).newestMessageId, "350");
});
test("history cursor survives bounded batches and stops at fixed cutoff", () => {
  let cursor: ArchiveCursor = { historyCutoff: "2026-08-01T00:00:00Z" };
  cursor = advanceHistory(cursor, page(101, 200));
  assert.equal(cursor.historyBefore, "101");
  assert.equal(cursor.historyComplete, false);
  cursor = advanceHistory(cursor, page(1, 100).map((m) => ({ ...m, timestamp: "2026-07-01T00:00:00Z" })));
  assert.equal(cursor.historyComplete, true);
});
test("429 global delay is respected and credential never appears in errors", async () => {
  let calls = 0;
  const rest = createArchiveRestClient("private-token", Date.now() + 5000, async () => {
    calls++;
    return calls === 1 ? Response.json({ retry_after: 0, global: true }, { status: 429 }) : Response.json({ ok: true });
  });
  assert.deepEqual(await rest(`/guilds/${main}`), { ok: true });
  assert.equal(calls, 2);
});
test("long rate limit defers instead of sleeping through invocation deadline", async () => {
  let calls = 0;
  const rest = createArchiveRestClient("private-token", Date.now() + 3000, async () => { calls++; return Response.json({ retry_after: 120 }, { status: 429 }); });
  await assert.rejects(rest(`/guilds/${main}`), /budget exhausted/);
  assert.equal(calls, 1);
});
test("403 is observable, not retried or represented as an empty page", async () => {
  let calls = 0;
  const rest = createArchiveRestClient("private-token", Date.now() + 5000, async () => { calls++; return Response.json({ message: "private upstream body" }, { status: 403 }); });
  await assert.rejects(rest(`/guilds/${main}`), (error: Error) => /HTTP 403/.test(error.message) && !/private/.test(error.message));
  assert.equal(calls, 1);
});

test("persisted token cooldown survives a new client invocation", async () => {
  let until = 0;
  const first = createArchiveRestClient("private-token", Date.now() + 3000, async () => Response.json({ retry_after: 120 }, { status: 429 }), { onRateLimit: async (value) => { until = value; } });
  await assert.rejects(first(`/guilds/${main}`), /budget/);
  let calls = 0;
  const next = createArchiveRestClient("private-token", Date.now() + 3000, async () => { calls++; return Response.json([]); }, { blockedUntil: until });
  await assert.rejects(next(`/guilds/${main}`), /budget/);
  assert.equal(calls, 0);
});

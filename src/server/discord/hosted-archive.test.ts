import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { neonConfig } from "@neondatabase/serverless";
import { syncDiscordArchiveFromRest, nextArchiveGuild } from "./hosted-archive";
import { archiveDiscordRestMessages } from "./message-archive";

const pg = new PGlite();
const guild = "850543329037123585", channel = "850543329037123586";
const originalFetch = globalThis.fetch;
const previousEnv = { ...process.env };
const originalNeonFetch = neonConfig.fetchFunction;
let messages = Array.from({ length: 250 }, (_, i) => ({ id: String(1000 + i), channel_id: channel, author: { id: "author" }, content: "Original", timestamp: "2026-09-01T00:00:00Z" }));

before(async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
  process.env.DISCORD_GUILD_ID = guild;
  process.env.DISCORD_ARCHIVE_GUILD_IDS = guild;
  process.env.DISCORD_BOT_TOKEN = "test-token";
  await pg.exec(`
    create table discord_channels(id text primary key,guild_id text not null,parent_id text,parent_name text,name text not null,channel_type text not null,purpose text default 'unknown',mapped_project_id uuid,is_archived boolean default false,first_seen_at timestamptz default now(),updated_at timestamptz default now());
    create table discord_sync_state(key text primary key,guild_id text not null,scope text not null,channel_id text,last_discord_snowflake text,last_successful_sync_at timestamptz,last_error text,metadata jsonb,updated_at timestamptz default now());
  `);
  await pg.exec(readFileSync("drizzle/0021_discord_message_archive.sql", "utf8"));
  await pg.exec(readFileSync("drizzle/0024_discord_video_summaries.sql", "utf8"));
  // Execute the production Drizzle/Neon SQL against isolated PostgreSQL, never a live URL.
  neonConfig.fetchFunction = async (_url: unknown, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body)) as { query: string; params: unknown[] };
    if (request.query.includes("pg_database_size")) return Response.json({ fields: [{ name: "bytes", dataTypeID: 25 }], rows: [["0"]], rowCount: 1 });
    const result = await pg.query(request.query, request.params);
    return Response.json({ fields: result.fields, rows: result.rows.map((row) => result.fields.map((field) => {
      const value = (row as Record<string, unknown>)[field.name];
      if (value === null || value === undefined) return null;
      if (field.dataTypeID === 3802 || field.dataTypeID === 114) return JSON.stringify(value);
      if (value instanceof Date) return value.toISOString();
      return String(value);
    })), rowCount: result.affectedRows ?? result.rows.length });
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname !== "discord.com") throw new Error("Unexpected network request in isolated test.");
    if (url.pathname === `/api/v10/guilds/${guild}`) return Response.json({ id: guild, name: "Test Guild" });
    if (url.pathname.endsWith("/threads/active")) return Response.json({ threads: [] });
    if (url.pathname.endsWith("/channels")) return Response.json([{ id: channel, name: "Test channel", type: 0 }]);
    if (url.pathname.includes("/threads/archived/")) return Response.json({ threads: [], has_more: false });
    if (url.pathname.endsWith("/messages")) {
      const before = BigInt(url.searchParams.get("before") ?? "999999");
      return Response.json(messages.filter((m) => BigInt(m.id) < before).sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 100));
    }
    throw new Error(`Unexpected Discord path ${url.pathname}`);
  };
});
after(async () => { globalThis.fetch = originalFetch; neonConfig.fetchFunction = originalNeonFetch; process.env = previousEnv; await pg.close(); });

test("hosted SQL preserves replay, backfill and edited content with real PostgreSQL semantics", async () => {
  assert.equal(await nextArchiveGuild(), guild);
  for (let i = 0; i < 3; i++) {
    const result = await syncDiscordArchiveFromRest(guild, { maxChannels: 1 });
    assert.deepEqual(result.failures, []);
  }
  const count = () => pg.query<{ count: number }>("select count(*)::int as count from discord_archived_messages");
  assert.equal((await count()).rows[0].count, 250);
  const cursor = await pg.query<{ metadata: { historyComplete: boolean } }>("select metadata from discord_sync_state where scope='hosted_archive_channel'");
  assert.equal(cursor.rows[0].metadata.historyComplete, true);
  await syncDiscordArchiveFromRest(guild, { maxChannels: 1 });
  assert.equal((await count()).rows[0].count, 250);
  await archiveDiscordRestMessages([{ ...messages[249], content: "Edited", edited_timestamp: "2026-09-02T00:00:00Z" }], guild, null);
  await archiveDiscordRestMessages([messages[249]], guild, null);
  assert.equal((await pg.query<{ content: string }>("select content from discord_archived_messages where id='1249'")).rows[0].content, "Edited");
  // Simulate >1 page arriving between invocations; the frozen head survives the page budget.
  messages = [...messages, ...Array.from({ length: 350 }, (_, i) => ({ ...messages[0], id: String(1250 + i) }))];
  await syncDiscordArchiveFromRest(guild, { maxChannels: 1, maxPagesPerChannel: 1 });
  const pending = await pg.query<{ metadata: { newestMessageId: string; catchupBefore: string } }>("select metadata from discord_sync_state where scope='hosted_archive_channel'");
  assert.equal(pending.rows[0].metadata.newestMessageId, "1249");
  assert.ok(pending.rows[0].metadata.catchupBefore);
  for (let i = 0; i < 4; i++) await syncDiscordArchiveFromRest(guild, { maxChannels: 1, maxPagesPerChannel: 1 });
  assert.equal((await count()).rows[0].count, 600);
});

test("active lease prevents concurrent work; expired lease resumes", async () => {
  await pg.query("update discord_sync_state set metadata=$1 where key='hosted:archive:lease'", [JSON.stringify({ owner: "another-run", expiresAt: Date.now() + 120_000 })]);
  assert.match((await syncDiscordArchiveFromRest(guild)).skipped!, /lease/);
  await pg.query("update discord_sync_state set metadata=$1 where key='hosted:archive:lease'", [JSON.stringify({ owner: "crashed-run", expiresAt: 0 })]);
  assert.equal((await syncDiscordArchiveFromRest(guild, { maxChannels: 1 })).skipped, undefined);
});

test("failed guild credentials are observable and do not starve other approved guilds", async () => {
  const other = "1456519652279586992";
  process.env.DISCORD_ARCHIVE_GUILD_IDS = `${guild},${other}`;
  process.env.APPLICATION_GUILD_ID = other;
  delete process.env.APPLICATION_BOT_TOKEN;
  const savedTrubooToken=process.env.DISCORD_BOT_TOKEN;
  delete process.env.DISCORD_BOT_TOKEN;
  assert.equal(await nextArchiveGuild(), other);
  const result = await syncDiscordArchiveFromRest(other);
  assert.match(result.failures[0].error, /credential/);
  const recorded = await pg.query<{ guild_id: string; last_error: string }>("select guild_id,last_error from discord_sync_state where key=$1", [`guild:${other}:hosted_archive_sync`]);
  assert.equal(recorded.rows[0].guild_id, other);
  assert.ok(recorded.rows[0].last_error);
  assert.equal(await nextArchiveGuild(), guild);
  process.env.DISCORD_ARCHIVE_GUILD_IDS = guild;
  process.env.DISCORD_BOT_TOKEN=savedTrubooToken;
});

test("oldest-attempted selection reaches another channel after a capped run", async () => {
  const otherChannel = "850543329037123587";
  await pg.query("insert into discord_channels(id,guild_id,name,channel_type) values($1,$2,'Other','GuildText')", [otherChannel, guild]);
  // The fixture returns the original channel's messages, which must be rejected, not misattributed.
  const result = await syncDiscordArchiveFromRest(guild, { maxChannels: 1 });
  assert.equal(result.channelsScanned, 1);
  assert.equal(result.failures.at(-1)?.id, otherChannel);
  assert.match(result.failures.at(-1)!.error, /mismatched channel/);
  assert.equal((await pg.query<{ count: number }>("select count(*)::int as count from discord_archived_messages where channel_id=$1", [otherChannel])).rows[0].count, 0);
});

test("archived thread pagination persists its cursor and preserves guild/parent metadata", async () => {
  await pg.query("delete from discord_channels where id <> $1", [channel]);
  const threadKey = `hosted:${guild}:threads:${channel}:public`;
  await pg.query("update discord_sync_state set updated_at='1970-01-01' where key=$1", [threadKey]);
  const fallback = globalThis.fetch;
  const archivedAt = "2026-08-01T00:00:00.000Z";
  const thread = "850543329037123599";
  const beforeValues: Array<string | null> = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith(`/channels/${channel}/threads/archived/public`)) {
      beforeValues.push(url.searchParams.get("before"));
      return Response.json(beforeValues.length === 1 ? { threads: [{ id: thread, parent_id: channel, type: 11, name: "Archived thread", thread_metadata: { archived: true, archive_timestamp: archivedAt } }], has_more: true } : { threads: [], has_more: false });
    }
    return fallback(input, init);
  };
  try {
    await syncDiscordArchiveFromRest(guild, { maxChannels: 1 });
    const row = await pg.query<{ guild_id: string; parent_id: string; is_archived: boolean }>("select guild_id,parent_id,is_archived from discord_channels where id=$1", [thread]);
    assert.equal(row.rows[0].guild_id, guild);
    assert.equal(row.rows[0].parent_id, channel);
    assert.equal(row.rows[0].is_archived, true);
    await pg.query("update discord_sync_state set updated_at='1970-01-01' where key=$1", [threadKey]);
    await syncDiscordArchiveFromRest(guild, { maxChannels: 1 });
    assert.deepEqual(beforeValues, [null, archivedAt]);
    const completed = await pg.query<{ metadata: { hasMore: boolean; before: null } }>("select metadata from discord_sync_state where key=$1", [threadKey]);
    assert.equal(completed.rows[0].metadata.hasMore, false);
    assert.equal(completed.rows[0].metadata.before, null);
  } finally { globalThis.fetch = fallback; }
});


test("changed heads outrank quiet channels; unchanged and deleted heads do not cause repeated reads", async () => {
  const quiet = "850543329037123588", busy = "850543329037123599";
  await pg.query("delete from discord_channels");
  await pg.query("delete from discord_sync_state where scope='hosted_archive_channel'");
  let head = "1600000000000000000";
  const reads: string[] = [];
  const priorFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/channels')) return Response.json([
      {id: quiet, type: 0, last_message_id: null},
      {id: busy, type: 0, last_message_id: head},
    ]);
    if (url.pathname.endsWith('/messages')) {
      const id = url.pathname.split('/').at(-2)!;
      reads.push(id);
      // A deleted head can exceed the latest message actually returned by Discord.
      return Response.json(id === busy ? [{...messages[0], channel_id: busy, id: '1599999999999999999'}] : []);
    }
    return priorFetch(input);
  };
  try {
    await syncDiscordArchiveFromRest(guild, {maxChannels: 1});
    assert.equal(reads[0], busy);
    await syncDiscordArchiveFromRest(guild, {maxChannels: 2});
    reads.length = 0;
    await syncDiscordArchiveFromRest(guild, {maxChannels: 2});
    assert.deepEqual(reads, [], 'unchanged channels with completed history require no message reads');
    head = '1600000000000000001';
    await syncDiscordArchiveFromRest(guild, {maxChannels: 1});
    assert.deepEqual(reads, [busy]);
    reads.length = 0;
    await syncDiscordArchiveFromRest(guild, {maxChannels: 1});
    assert.deepEqual(reads, [], 'a deleted advertised head must not remain perpetually hot');
    await pg.query("update discord_sync_state set metadata=jsonb_set(metadata,'{lastPolledAt}','0') where channel_id=$1", [quiet]);
    await syncDiscordArchiveFromRest(guild, {maxChannels: 1});
    assert.deepEqual(reads, [quiet], 'quiet channels still receive periodic edit reconciliation');
  } finally { globalThis.fetch = priorFetch; }
});


test("TXT contents persist, survive replay without refetch, and match the attachment search index", async () => {
  const priorFetch = globalThis.fetch; let downloads = 0;
  globalThis.fetch = async (input, init) => {
    if (String(input).startsWith("https://cdn.discordapp.com/")) { downloads++; return new Response("attachmentonlyterm useful context"); }
    return priorFetch(input, init);
  };
  try {
    const message = { id: "1600000000000000999", channel_id: channel, author: { id: "author" }, content: "", timestamp: "2026-09-01T00:00:00Z", attachments: [{ id: "1600000000000000998", filename: "context.txt", size: 32, url: `https://cdn.discordapp.com/attachments/${channel}/1600000000000000998/context.txt` }] };
    await archiveDiscordRestMessages([message], guild, null);
    await archiveDiscordRestMessages([message], guild, null);
    assert.equal(downloads, 1);
    await pg.exec(readFileSync("drizzle/0025_discord_text_attachment_search.sql", "utf8"));
    const result = await pg.query<{id: string}>(`SELECT id FROM discord_archived_messages WHERE jsonb_to_tsvector('simple', attachments, '["string"]'::jsonb) @@ websearch_to_tsquery('simple', 'attachmentonlyterm')`);
    assert.deepEqual(result.rows.map(r => r.id), [message.id]);
  } finally { globalThis.fetch = priorFetch; }
});

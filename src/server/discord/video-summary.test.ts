import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { neonConfig } from "@neondatabase/serverless";
import { runVideoSummaryTick, videoSummaryConfiguration } from "./video-summary-queue";
import { createVideoProvider, validateAttachmentUrl, VIDEO_MAX_BYTES, VIDEO_MODEL, type VideoJob } from "./video-summary-provider";

const guild = "850543329037123585", channel = "1306597648144531506", message = "1306597648144531507", attachment = "1306597648144531508";
const job: VideoJob = { message_id: message, channel_id: channel, attachment_id: attachment, guild_id: guild, filename: "clip.mp4", file_name: null };
const env = { DISCORD_VIDEO_SUMMARIES_ENABLED: "true", GEMINI_FREE_TIER_CONFIRMED: "true", GEMINI_API_KEY: "test-google", DISCORD_BOT_TOKEN: "test-bot", DISCORD_GUILD_ID: guild };
const pg = new PGlite();
const savedFetch = neonConfig.fetchFunction, savedUrl = process.env.DATABASE_URL;
let mode: "ok" | "quota" | "processing" = "ok";
let calls: string[] = [];
const fake: typeof fetch = async (input, init) => {
  const url = String(input); calls.push(url);
  if (url.startsWith("https://discord.com/")) {
    assert.equal(new Headers(init?.headers).get("authorization"), "Bot test-bot");
    return Response.json({ id: message, channel_id: channel, attachments: [{ id: attachment, size: 4, content_type: "video/mp4", url: `https://cdn.discordapp.com/attachments/${channel}/${attachment}/clip.mp4?ex=fresh` }] });
  }
  if (url.startsWith("https://cdn.discordapp.com/")) {
    assert.equal(new Headers(init?.headers).get("authorization"), null);
    assert.equal(init?.redirect, "error");
    return new Response(new Uint8Array([1,2,3,4]), { headers: { "content-length": "4" } });
  }
  assert.ok(url.startsWith("https://generativelanguage.googleapis.com/"));
  assert.equal(init?.redirect, "error");
  if (url.includes("/upload/v1beta/files")) return new Response(null, { headers: { "x-goog-upload-url": "https://generativelanguage.googleapis.com/upload-session" } });
  if (url.endsWith("/upload-session")) {
    assert.equal((await new Response(init?.body).arrayBuffer()).byteLength, 4);
    return Response.json({ file: { name: "files/test", uri: "https://generativelanguage.googleapis.com/v1beta/files/test", state: "PROCESSING", mimeType: "video/mp4" } });
  }
  if (init?.method === "DELETE") return new Response(null);
  assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "test-google");
  if (url.endsWith("/files/test")) return Response.json({ name: "files/test", uri: url, state: mode === "processing" ? "PROCESSING" : "ACTIVE", mimeType: "video/mp4" });
  assert.ok(url.endsWith(`/models/${VIDEO_MODEL}:generateContent`));
  const body = JSON.parse(String(init?.body));
  assert.equal(body.contents[0].parts[0].videoMetadata.endOffset, "300s");
  assert.equal(body.contents[0].parts[0].videoMetadata.fps, 1);
  if (mode === "quota") return new Response(null, { status: 429 });
  return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ description: "A game character clips through a door.", spokenContext: "The speaker demonstrates the collision issue.", observations: [{ timestamp: "00:03", detail: "Character passes through the door." }], uncertainty: "Game title is not visible." }) }] } }] });
};

before(async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
  await pg.exec(readFileSync(new URL('../../../drizzle/0021_discord_message_archive.sql', import.meta.url), 'utf8'));
  await pg.exec(readFileSync(new URL('../../../drizzle/0024_discord_video_summaries.sql', import.meta.url), 'utf8'));
  await pg.exec("CREATE TABLE discord_sync_state(key text PRIMARY KEY,guild_id text NOT NULL,scope text NOT NULL,metadata jsonb,updated_at timestamptz)");
  neonConfig.fetchFunction = async (_url: unknown, init?: RequestInit) => {
    const req = JSON.parse(String(init?.body)); const result = await pg.query(req.query,req.params);
    return Response.json({ fields: result.fields, rows: result.rows.map(row => result.fields.map(field => {
      const v = (row as Record<string, unknown>)[field.name];
      return v == null ? null : field.dataTypeID === 3802 ? JSON.stringify(v) : v instanceof Date ? v.toISOString() : String(v);
    })), rowCount: result.affectedRows ?? result.rows.length });
  };
});
after(async () => { neonConfig.fetchFunction = savedFetch; if (savedUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = savedUrl; await pg.close(); });

async function reset() {
  mode = "ok"; calls = [];
  await pg.exec("TRUNCATE discord_video_summaries,discord_video_summary_daily,discord_sync_state,discord_archived_messages CASCADE");
  await pg.query("INSERT INTO discord_archived_messages(id,guild_id,channel_id,author_discord_user_id,created_at,attachments) VALUES ($1,$2,$3,'author',now(),$4::jsonb)", [message,guild,channel,JSON.stringify([{id:attachment,filename:"clip.mp4",content_type:"video/mp4",size:4}])]);
}

test("disabled or unconfirmed free-tier configuration makes no provider calls", async () => {
  assert.equal(videoSummaryConfiguration({}).enabled,false);
  assert.deepEqual(await runVideoSummaryTick({...env,GEMINI_FREE_TIER_CONFIRMED:"false"},fake),{state:"free_tier_configuration_required"});
  assert.equal(calls.length,0);
  assert.throws(() => videoSummaryConfiguration({...env,DISCORD_VIDEO_SUMMARY_GUILD_IDS:"999999999999999999"}),/approved/);
});

test("attachment retrieval rejects arbitrary, redirected and mismatched URLs", async () => {
  for (const url of ["http://cdn.discordapp.com/file", "https://127.0.0.1/secret", `https://cdn.discordapp.com/attachments/${channel}/999999999999999999/a.mp4`, `https://cdn.discordapp.com.evil.test/attachments/${channel}/${attachment}/a.mp4`]) assert.throws(() => validateAttachmentUrl(url,job));
  const oversized: typeof fetch = async () => Response.json({id:message,channel_id:channel,attachments:[{id:attachment,size:VIDEO_MAX_BYTES+1,content_type:"video/mp4"}]});
  await assert.rejects(createVideoProvider("key","bot",oversized).upload(job),/size_limit/);
});

test("scheduler stages upload and summary automatically, caches searchable context and never reprocesses completed videos", async () => {
  await reset();
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"uploaded"});
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"complete"});
  const row=(await pg.query<{attachment_summaries:Array<{description:string}>}>("SELECT attachment_summaries FROM discord_archived_messages")).rows[0];
  assert.match(row.attachment_summaries[0].description,/door/);
  assert.equal((await pg.query("SELECT * FROM discord_archived_messages WHERE to_tsvector('simple',attachment_summaries::text) @@ websearch_to_tsquery('simple','collision')")).rows.length,1);
  const count=calls.length;
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"idle"}); assert.equal(calls.length,count);
  assert.equal((await pg.query<{attempts:number}>("SELECT attempts FROM discord_video_summary_daily")).rows[0].attempts,2);
});

test("processing resumes later; quotas pause globally instead of using paid fallback", async () => {
  await reset(); await runVideoSummaryTick(env,fake); mode="processing";
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"processing"});
  await pg.exec("UPDATE discord_video_summaries SET next_attempt_at=now()"); mode="quota";
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"deferred_or_failed",error:"gemini_quota"});
  const count=calls.length;
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"busy_or_quota_cooldown"}); assert.equal(calls.length,count);
  assert.equal((await pg.query<{status:string}>("SELECT status FROM discord_video_summaries")).rows[0].status,"retry");
});

test("daily cap and an active lease stop duplicate uploads", async () => {
  await reset(); await pg.exec("INSERT INTO discord_video_summary_daily VALUES ((now() AT TIME ZONE 'UTC')::date,10)");
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"daily_limit"}); assert.equal(calls.length,0);
  await pg.exec("UPDATE discord_sync_state SET metadata=jsonb_build_object('until',now()+interval '2 minutes')");
  assert.deepEqual(await runVideoSummaryTick(env,fake),{state:"busy_or_quota_cooldown"}); assert.equal(calls.length,0);
});

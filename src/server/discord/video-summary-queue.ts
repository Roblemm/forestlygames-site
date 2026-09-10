import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { archiveBotToken, requireArchiveGuild } from "../../lib/discord-archive-config";
import { createVideoProvider, VideoFailure, VIDEO_MAX_BYTES, VIDEO_MAX_SECONDS, VIDEO_MODEL, type VideoJob } from "./video-summary-provider";

const leaseKey = "video-summary:coordinator";
type Job = VideoJob & { failures: number };

export function videoSummaryConfiguration(env: Record<string, string | undefined> = process.env) {
  if (env.DISCORD_VIDEO_SUMMARIES_ENABLED !== "true") return { enabled: false as const, reason: "disabled" };
  if (!env.GEMINI_API_KEY || env.GEMINI_FREE_TIER_CONFIRMED !== "true") return { enabled: false as const, reason: "free_tier_configuration_required" };
  // The bot's main guild only by default. Archive access to application guilds is not an upload opt-in.
  const guilds = [...new Set((env.DISCORD_VIDEO_SUMMARY_GUILD_IDS?.trim() || env.DISCORD_GUILD_ID || "").split(",").map(s => s.trim()).filter(Boolean))];
  if (!guilds.length) return { enabled: false as const, reason: "guild_configuration_required" };
  for (const guild of guilds) requireArchiveGuild(env, guild);
  return { enabled: true as const, guilds, key: env.GEMINI_API_KEY };
}

/** One bounded stage per scheduled invocation; file processing resumes on a later invocation. */
export async function runVideoSummaryTick(env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = fetch) {
  const config = videoSummaryConfiguration(env);
  if (!config.enabled) return { state: config.reason };
  const db = getDb();
  const token = randomUUID();
  const lease = await db.execute(sql`
    INSERT INTO discord_sync_state(key,guild_id,scope,metadata,updated_at) VALUES (${leaseKey},${config.guilds[0]},'video_summary',jsonb_build_object('lease',${token}::text,'until',now()+interval '2 minutes'),now())
    ON CONFLICT(key) DO UPDATE SET metadata=discord_sync_state.metadata || jsonb_build_object('lease',${token}::text,'until',now()+interval '2 minutes'),updated_at=now()
    WHERE COALESCE((discord_sync_state.metadata->>'until')::timestamptz,'epoch')<now()
      AND COALESCE((discord_sync_state.metadata->>'cooldownUntil')::timestamptz,'epoch')<now()
    RETURNING key
  `);
  if (!lease.rows.length) return { state: "busy_or_quota_cooldown" };
  let job: Job | undefined;
  try {
    // Discover recent videos after either REST or Gateway ingestion, without modifying either importer.
    await db.execute(sql`
      INSERT INTO discord_video_summaries(message_id,attachment_id,guild_id,channel_id,filename,status)
      SELECT m.id,a->>'id',m.guild_id,m.channel_id,COALESCE(a->>'filename',a->>'name','video'),
        CASE WHEN COALESCE(a->>'size','0')::numeric > ${VIDEO_MAX_BYTES} THEN 'skipped_size' ELSE 'pending' END
      FROM discord_archived_messages m CROSS JOIN LATERAL jsonb_array_elements(m.attachments) a
      WHERE m.guild_id=ANY(string_to_array(${config.guilds.join(',')},',')) AND m.created_at>=now()-interval '7 days'
        AND COALESCE(a->>'content_type',a->>'contentType','') LIKE 'video/%'
        AND a->>'id' ~ '^[0-9]{17,20}$' AND COALESCE(a->>'size','0') ~ '^[0-9]+$'
        AND NOT EXISTS(SELECT 1 FROM discord_video_summaries s WHERE s.message_id=m.id AND s.attachment_id=a->>'id')
      ORDER BY m.created_at DESC LIMIT 20 ON CONFLICT DO NOTHING
    `);
    const next = await db.execute<Job>(sql`
      SELECT * FROM discord_video_summaries WHERE guild_id=ANY(string_to_array(${config.guilds.join(',')},','))
      AND status IN ('pending','processing','retry') AND next_attempt_at<=now()
      ORDER BY created_at,attachment_id LIMIT 1
    `);
    job = next.rows[0];
    if (!job) return { state: "idle" };
    const provider = createVideoProvider(config.key, archiveBotToken(env, job.guild_id), fetcher);
    let file = job.file_name ? await provider.getFile(job.file_name) : null;
    if (file?.state === "PROCESSING") {
      await db.execute(sql`UPDATE discord_video_summaries SET next_attempt_at=now()+interval '30 minutes',updated_at=now() WHERE message_id=${job.message_id} AND attachment_id=${job.attachment_id}`);
      return { state: "processing" };
    }
    if (file && file.state !== "ACTIVE") throw new VideoFailure("provider_file_failed");
    // Count uploads AND generation attempts, including failed attempts; never switch models or paid tiers.
    const budget = await db.execute(sql`
      INSERT INTO discord_video_summary_daily(day,attempts) VALUES ((now() AT TIME ZONE 'UTC')::date,1)
      ON CONFLICT(day) DO UPDATE SET attempts=discord_video_summary_daily.attempts+1
      WHERE discord_video_summary_daily.attempts<10 RETURNING attempts
    `);
    if (!budget.rows.length) return { state: "daily_limit" };
    if (!file) {
      file = await provider.upload(job);
      await db.execute(sql`UPDATE discord_video_summaries SET file_name=${file.name},status='processing',last_error=null,next_attempt_at=now(),updated_at=now() WHERE message_id=${job.message_id} AND attachment_id=${job.attachment_id}`);
      return { state: "uploaded" };
    }
    const summary = await provider.summarize(file);
    const record = JSON.stringify({ attachmentId: job.attachment_id, filename: job.filename, model: VIDEO_MODEL, generatedAt: new Date().toISOString(), coverage: `First ${VIDEO_MAX_SECONDS} seconds maximum; 1 frame/second sampling. AI-generated context, not verified facts.`, ...summary });
    // Publish and complete in one statement: retries never expose half-completed summaries.
    await db.execute(sql`
      WITH published AS (
        UPDATE discord_archived_messages SET attachment_summaries=COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(attachment_summaries) x WHERE x->>'attachmentId'<>${job.attachment_id}),'[]'::jsonb) || jsonb_build_array(${record}::jsonb)
        WHERE id=${job.message_id} AND guild_id=${job.guild_id} RETURNING id
      ) UPDATE discord_video_summaries SET status='complete',summary=${record}::jsonb,last_error=null,updated_at=now()
        WHERE message_id IN (SELECT id FROM published) AND attachment_id=${job.attachment_id}
    `);
    // Provider files expire automatically as a fallback if best-effort immediate deletion fails.
    await provider.removeFile(file.name).catch(() => {});
    return { state: "complete" };
  } catch (error) {
    if (!job) throw error;
    const failure = error instanceof VideoFailure ? error : new VideoFailure("processing_interrupted", true);
    if (job) {
      const expired = failure.code === "gemini_http_404" && !!job.file_name;
      const quota = failure.code.endsWith("_quota");
      const retry = expired || (failure.retryable && (quota || job.failures < 4));
      await db.execute(sql`UPDATE discord_video_summaries SET status=${retry ? "retry" : "failed"},file_name=${expired ? null : job.file_name},failures=failures+${quota ? 0 : 1},last_error=${failure.code},next_attempt_at=now()+${failure.delaySeconds}*interval '1 second',updated_at=now() WHERE message_id=${job.message_id} AND attachment_id=${job.attachment_id}`);
      if (quota) await db.execute(sql`UPDATE discord_sync_state SET metadata=metadata || jsonb_build_object('cooldownUntil',now()+interval '24 hours') WHERE key=${leaseKey} AND metadata->>'lease'=${token}`);
    }
    return { state: "deferred_or_failed", error: failure.code };
  } finally {
    await db.execute(sql`UPDATE discord_sync_state SET metadata=metadata-'lease'-'until',updated_at=now() WHERE key=${leaseKey} AND metadata->>'lease'=${token}`);
  }
}

import { archiveStatus, syncDiscordArchiveFromRest } from "@/server/discord/message-archive";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) {
    return Response.json({ error: "DISCORD_GUILD_ID not set" }, { status: 500 });
  }

  const before = await archiveStatus(guildId);
  const result = await syncDiscordArchiveFromRest(guildId, {
    lookbackHours: Number.parseInt(process.env.DISCORD_ARCHIVE_CRON_LOOKBACK_HOURS ?? "6", 10),
    maxChannels: Number.parseInt(process.env.DISCORD_ARCHIVE_CRON_MAX_CHANNELS ?? "250", 10),
    maxPagesPerChannel: Number.parseInt(process.env.DISCORD_ARCHIVE_CRON_MAX_PAGES_PER_CHANNEL ?? "2", 10),
    concurrency: Number.parseInt(process.env.DISCORD_ARCHIVE_CRON_CONCURRENCY ?? "3", 10),
  });
  const after = await archiveStatus(guildId);

  return Response.json({
    ok: result.failures.length === 0,
    imported: result.imported,
    channelsScanned: result.channelsScanned,
    failures: result.failures.slice(0, 25),
    beforeNewestMessageAt: before.newestMessageAt,
    afterNewestMessageAt: after.newestMessageAt,
  });
}

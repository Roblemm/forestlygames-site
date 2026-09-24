import { nextArchiveGuild, syncDiscordArchiveFromRest } from "@/server/discord/hosted-archive";
import { boundedInteger, requireArchiveGuild } from "@/lib/discord-archive-config";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // Separate archive credentials leave the existing budget cron credential untouched.
  const secret = process.env.ARCHIVE_CRON_SECRET ?? process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const requestedGuild=new URL(request.url).searchParams.get("guildId");
  let guildId:string;
  try {guildId=requestedGuild!==null?requireArchiveGuild(process.env,requestedGuild):await nextArchiveGuild();}
  catch {return Response.json({ok:false,error:"Server is not approved for message syncing."},{status:400});}
  try {
    const result = await syncDiscordArchiveFromRest(guildId, {
      deadline: Date.now() + 40_000,
      maxChannels: boundedInteger(process.env.DISCORD_ARCHIVE_CRON_MAX_CHANNELS, 40, 100),
      maxPagesPerChannel: boundedInteger(process.env.DISCORD_ARCHIVE_CRON_MAX_PAGES_PER_CHANNEL, 2, 5),
    });
    return Response.json({ ok: result.failures.length === 0, ...result }, { status: result.failures.length ? 503 : 200 });
  } catch {
    console.error("[discord archive] Hosted coordinator failed before completion; check configuration and database availability.");
    return Response.json({ ok: false, error: "Archive coordinator failed; check server configuration and sync state." }, { status: 503 });
  }
}

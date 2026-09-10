import { timingSafeEqual } from "node:crypto";
import { runVideoSummaryTick } from "@/server/discord/video-summary-queue";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.ARCHIVE_CRON_SECRET ?? process.env.CRON_SECRET;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return new Response("Unauthorized", { status: 401 });
  try { return Response.json(await runVideoSummaryTick()); }
  catch { return Response.json({ state: "failed", error: "video_summary_configuration_or_storage_failure" }, { status: 503 }); }
}

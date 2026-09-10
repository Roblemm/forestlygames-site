interface Env { ARCHIVE_SYNC_URL: string; CRON_SECRET: string; ARCHIVE_SCHEDULER_ENABLED?: string }
async function run(env: Env) {
  if (env.ARCHIVE_SCHEDULER_ENABLED !== "true") return { state: "disabled" };
  // Continuous operation; the explicit enable flag remains the operational kill switch.
  const url = new URL(env.ARCHIVE_SYNC_URL);
  if (url.protocol !== "https:" || url.hostname !== "www.forestlygames.com" || url.pathname !== "/api/cron/discord-archive-sync" || url.search || url.username || url.password || !env.CRON_SECRET) throw new Error("Invalid archive scheduler configuration.");
  // Workers supports only manual/follow. Refuse redirects without forwarding the credential.
  // Independent invocations: long archive batches never use the video's processing time budget.
  const results = await Promise.allSettled([
    fetch(url, { headers: { authorization: `Bearer ${env.CRON_SECRET}` }, redirect: "manual", signal: AbortSignal.timeout(55_000) }).then(async response => {
      await response.body?.cancel();
      if (!response.ok) throw new Error(`Hosted archive returned HTTP ${response.status}.`);
      return response.status;
    }),
    fetch("https://www.forestlygames.com/api/cron/discord-video-summaries", { headers: { authorization: `Bearer ${env.CRON_SECRET}` }, redirect: "manual", signal: AbortSignal.timeout(55_000) }).then(async response => {
      if (!response.ok) { await response.body?.cancel(); throw new Error(`Video summaries returned HTTP ${response.status}.`); }
      const data = await response.json() as { state: string };
      return data.state;
    }),
  ]);
  const failure = results.find(result => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
  return { state: "complete", upstreamStatus: results[0].status === "fulfilled" ? results[0].value : null, videoSummaries: results[1].status === "fulfilled" ? results[1].value : null };
}
async function authorized(request: Request, secret: string) {
  if (!secret) return false;
  const hash = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a,b] = await Promise.all([hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`)]);
  let difference = 0; for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
export default {
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    console.log("Hosted archive invocation started.");
    console.log(await run(env));
  },
  /** Authenticated operational probe executes exactly the same bounded job as cron. */
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!await authorized(request, env.CRON_SECRET)) return new Response("Unauthorized", { status: 401 });
    if (request.method !== "POST" || new URL(request.url).pathname !== "/run") return new Response("Not found", { status: 404 });
    try { return Response.json(await run(env)); }
    catch (error) {
      const message = error instanceof Error ? error.message.replaceAll(env.CRON_SECRET, "[redacted]").slice(0,500) : "Scheduler upstream request failed or timed out.";
      console.error(message);
      return Response.json({ state: "failed", error: message }, { status: 502 });
    }
  },
} satisfies ExportedHandler<Env>;

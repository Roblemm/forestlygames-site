interface Env { ARCHIVE_SYNC_URL: string; CRON_SECRET: string; ARCHIVE_SCHEDULER_ENABLED?: string; ARCHIVE_SCHEDULER_STOP_AT?: string }

export default {
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    // Deploy disabled, validate the route, then explicitly activate in the secret/config store.
    if (env.ARCHIVE_SCHEDULER_ENABLED !== "true") return;
    // Pilot must expire automatically so unattended runs cannot exhaust the free quota.
    const stopAt = Date.parse(env.ARCHIVE_SCHEDULER_STOP_AT ?? "");
    if (!Number.isFinite(stopAt)) throw new Error("A valid pilot stop timestamp is required.");
    if (Date.now() >= stopAt) return;
    const url = new URL(env.ARCHIVE_SYNC_URL);
    if (url.protocol !== "https:" || url.pathname !== "/api/cron/discord-archive-sync" || url.search || url.username || url.password || !env.CRON_SECRET) {
      throw new Error("Invalid archive scheduler configuration.");
    }
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` }, redirect: "error",
      signal: AbortSignal.timeout(55_000),
    });
    // Never log response bodies: they can contain private channel IDs and failure details.
    await response.body?.cancel();
    if (!response.ok) throw new Error(`Hosted archive returned HTTP ${response.status}; inspect Neon sync status.`);
    console.log("Hosted archive invocation completed.");
  },
} satisfies ExportedHandler<Env>;

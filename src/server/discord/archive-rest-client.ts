/** One serial client per hosted run: route/global limits cannot race within a run. */
export function createArchiveRestClient(token: string, deadline: number, fetcher = fetch, limits: { blockedUntil?: number; onRateLimit?: (until: number) => Promise<void> } = {}) {
  let blockedUntil = limits.blockedUntil ?? 0;
  return async function rest<T>(path: string): Promise<T> {
    if (!/^\/(guilds|channels)\/\d{17,20}(\/|$)/.test(path)) throw new Error("Invalid archive REST path.");
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = Math.max(0, blockedUntil - Date.now());
      if (Date.now() + wait + 1500 >= deadline) throw new Error("Archive run budget exhausted; retry next run.");
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      let response: Response;
      try {
        response = await fetcher(`https://discord.com/api/v10${path}`, {
          headers: { Authorization: `Bot ${token}` },
          signal: AbortSignal.timeout(Math.min(8000, deadline - Date.now())),
          redirect: "error",
        });
      } catch {
        if (attempt === 3) throw new Error("Discord archive network request failed.");
        blockedUntil = Date.now() + 500 * 2 ** attempt;
        continue;
      }
      const body = await response.json().catch(() => null);
      if (response.status === 429) {
        const seconds = Number(body?.retry_after ?? response.headers.get("retry-after") ?? 1);
        blockedUntil = Date.now() + (Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 1000) + 100;
        await limits.onRateLimit?.(blockedUntil);
        continue;
      }
      if (response.status >= 500) {
        blockedUntil = Date.now() + 500 * 2 ** attempt;
        continue;
      }
      if (!response.ok) throw new Error(`Discord archive HTTP ${response.status} (${path.split("?")[0]}).`);
      if (body === null) throw new Error("Discord archive returned invalid JSON.");
      if (response.headers.get("x-ratelimit-remaining") === "0") {
        const reset = Number(response.headers.get("x-ratelimit-reset-after") ?? 1);
        blockedUntil = Date.now() + (Number.isFinite(reset) ? reset * 1000 : 1000) + 100;
      }
      return body as T;
    }
    throw new Error("Discord archive retries exhausted; retry next scheduled run.");
  };
}

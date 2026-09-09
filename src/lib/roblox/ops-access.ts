import { analyticsInput, analyticsPollInput, groupInput, groupMemberInput } from "../forestly-ops-contract";
import { DEFAULT_ROBLOX_ACQUISITION_WATCHLIST } from "./acquisition-watchlist";

type Envelope = { done?: boolean; path?: string; error?: { code?: number }; response?: unknown };
export type RobloxMember = { path: string; user: string; role?: string; roles: string[]; updateTime?: string };
export type RobloxRole = { path: string; displayName: string; rank: number };
const API = "https://apis.roblox.com";

export async function requestRoblox<T = Envelope>(path: string, init: RequestInit, deadline: number, retry = true): Promise<T> {
  const key = process.env.ROBLOX_ANALYTICS_API_KEY?.trim();
  if (!key) throw new Error("Roblox API key is not configured.");
  for (let attempt = 0; attempt < 3; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 500) throw new Error("Roblox query deadline reached; retry later.");
    const r = await fetch(`${API}${path}`, { ...init, headers: { "x-api-key": key, "content-type": "application/json" }, redirect: "error", signal: AbortSignal.timeout(Math.min(8000, remaining)), cache: "no-store" });
    if (retry && (r.status === 429 || r.status >= 500) && attempt < 2) {
      const retry = r.headers.get("retry-after");
      const seconds = retry ? Number(retry) : NaN;
      const ms = r.status === 429 && Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : 500 * (attempt + 1);
      await r.body?.cancel();
      if (Date.now() + ms + 500 >= deadline) throw new Error("Roblox rate limit exceeds this request budget; retry later.");
      await new Promise(resolve => setTimeout(resolve, ms));
      continue;
    }
    if (!r.ok) throw new Error(`Roblox returned HTTP ${r.status}; ${r.status === 401 || r.status === 403 ? "check API key resource permissions" : "upstream request failed"}.`);
    return await r.json() as T;
  }
  throw new Error("Roblox request did not complete.");
}
const request = requestRoblox;
function validateOperation(universeId: string, path: string | undefined) {
  if (!path?.startsWith(`v1/universes/${universeId}/operations/metrics/`) || !/^[A-Za-z0-9/_-]+$/.test(path)) throw new Error("Roblox returned an unexpected operation path.");
  return path;
}
function analyticsResult(result: Envelope, universeId: string) {
  if (result.error) throw new Error(`Roblox analytics operation failed (code ${result.error.code ?? "unknown"}).`);
  if (result.done === false) return { status: "pending", operationPath: validateOperation(universeId, result.path), universeId, retryAfterSeconds: 5, result: null };
  if (!result.response) throw new Error("Roblox returned no analytics response; this is not a zero value.");
  return { status: "complete", universeId, result: result.response };
}
export async function pollOpsAnalytics(input: unknown) {
  const a = analyticsPollInput.parse(input);
  if (!DEFAULT_ROBLOX_ACQUISITION_WATCHLIST.some(g => g.universeId === a.universeId)) throw new Error("Experience is not in the approved watchlist.");
  const path = validateOperation(a.universeId, a.operationPath);
  return { ...analyticsResult(await request(`/analytics-query-api/${path}`, {}, Date.now() + 15000), a.universeId), observedAt: new Date().toISOString() };
}

export async function getOpsAnalytics(input: unknown) {
  const a = analyticsInput.parse(input);
  if (!DEFAULT_ROBLOX_ACQUISITION_WATCHLIST.some(g => g.universeId === a.universeId)) throw new Error("Experience is not in the approved watchlist.");
  if (a.metric === "PeakConcurrentPlayers" && Date.parse(a.start) < Date.now() - 28 * 86400_000) throw new Error("Peak CCU only retains 28 days.");
  const deadline = Date.now() + 25_000;
  let result = await request(`/analytics-query-api/v1/universes/${a.universeId}/metrics`, { method: "POST", body: JSON.stringify({ metric: a.metric, granularity: "OneDay", startTime: `${a.start}T00:00:00Z`, endTime: `${a.end}T00:00:00Z` }) }, deadline);
  for (let poll = 0; result.done === false && poll < 2; poll++) {
    validateOperation(a.universeId, result.path);
    await new Promise(resolve => setTimeout(resolve, 400));
    result = await request(`/analytics-query-api/${result.path}`, {}, deadline);
  }
  return { ...a, ...analyticsResult(result, a.universeId), granularity: "OneDay", observedAt: new Date().toISOString(), source: "Roblox Open Cloud Analytics", interpretation: "Aggregated experience data, not identifiable player-level analytics. Preserve upstream point status and units; missing data is not zero. Resume pending queries using roblox_get_analytics_operation." };
}

export async function getOpsGroupMember(input: unknown) {
  const a = groupMemberInput.parse(input);
  const query = new URLSearchParams({ maxPageSize: "1", filter: `user == 'users/${a.userId}'` });
  const result = await request<{ groupMemberships?: RobloxMember[] }>(`/cloud/v2/groups/${a.groupId}/memberships?${query}`, {}, Date.now() + 15000);
  const member = result.groupMemberships?.[0];
  if (!member || member.user !== `users/${a.userId}`) throw new Error("User is not a member of this group.");
  if (!Array.isArray(member.roles)) throw new Error("Roblox did not return the complete roles list; cannot safely prepare a role change.");
  return { groupId: a.groupId, userId: a.userId, member, observedAt: new Date().toISOString() };
}

export async function getOpsGroup(input: unknown, resource: "roles" | "memberships") {
  const a = groupInput.parse(input);
  const query = new URLSearchParams({ maxPageSize: String(a.limit) });
  if (a.pageToken) query.set("pageToken", a.pageToken);
  return { groupId: a.groupId, resource, result: await request(`/cloud/v2/groups/${a.groupId}/${resource}?${query}`, {}, Date.now() + 15_000), observedAt: new Date().toISOString() };
}

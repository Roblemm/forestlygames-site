import { robloxAnalyticsCatalog } from "./analytics-catalog";
import { universeReadInput, placeReadInput, analyticsInput, analyticsDimensionsInput, analyticsPollInput, groupInput, groupMemberInput } from "../forestly-ops-contract";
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
    if (!r.ok) {
      const detail = await r.json().catch(()=>null) as {message?:string;error?:{message?:string}} | null;
      const message = (detail?.error?.message ?? detail?.message ?? "").replaceAll(key,"[redacted]").slice(0,600);
      throw new Error(`Roblox returned HTTP ${r.status}; ${r.status === 401 || r.status === 403 ? "check API key resource permissions" : "upstream request failed"}.${message ? ` ${message}` : ""}`);
    }
    return await r.json() as T;
  }
  throw new Error("Roblox request did not complete.");
}
const request = requestRoblox;
function validateOperation(universeId: string, path: string | undefined) {
  if (!(path?.startsWith(`v1/universes/${universeId}/operations/metrics/`) || path?.startsWith(`v1/universes/${universeId}/operations/dimension-values/`)) || !/^[A-Za-z0-9/_-]+$/.test(path)) throw new Error("Roblox returned an unexpected operation path.");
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

export async function getOpsAnalytics(input: unknown, dimensionsOnly = false) {
  const a = dimensionsOnly ? analyticsDimensionsInput.parse(input) : analyticsInput.parse(input);
  const metric = robloxAnalyticsCatalog.find(m => m.metric === a.metric)!;
  const dimensions = dimensionsOnly ? (a as ReturnType<typeof analyticsDimensionsInput.parse>).dimensions : a.breakdown;
  if (!dimensionsOnly && !metric.granularities.some(g => g === a.granularity)) throw new Error("Granularity not supported; inspect roblox_list_analytics_metrics.");
  if ([...dimensions,...a.filter.map(f=>f.dimension)].some(d=>!metric.dimensions.some(s=>s===d))) throw new Error("Dimension not supported for this metric; inspect roblox_list_analytics_metrics.");
  if (Date.parse(a.start) < Date.now() - metric.retentionDays * 86400_000) throw new Error(`Metric retains ${metric.retentionDays} days.`);
  if (Date.parse(a.end)-Date.parse(a.start)>730*86400_000 && !["None","OneWeek","OneMonth"].includes(a.granularity)) throw new Error("Ranges over two years need weekly, monthly or aggregate granularity.");
  if (a.limit && (a.granularity !== "None" || (!dimensionsOnly && !a.breakdown.length))) throw new Error("Series limit requires aggregate granularity and a breakdown.");
  if (!DEFAULT_ROBLOX_ACQUISITION_WATCHLIST.some(g => g.universeId === a.universeId)) throw new Error("Experience is not in the approved watchlist.");
  if (a.metric === "PeakConcurrentPlayers" && Date.parse(a.start) < Date.now() - 28 * 86400_000) throw new Error("Peak CCU only retains 28 days.");
  const deadline = Date.now() + 25_000;
  let result = await request(`/analytics-query-api/v1/universes/${a.universeId}/${dimensionsOnly ? "dimension-values" : "metrics"}`, { method: "POST", body: JSON.stringify({ metric: a.metric, granularity: a.granularity, ...(dimensionsOnly ? {dimensions} : {breakdown:a.breakdown}), filter:a.filter, ...(a.limit ? {limit:a.limit} : {}), startTime: `${a.start}T00:00:00Z`, endTime: `${a.end}T00:00:00Z` }) }, deadline);
  for (let poll = 0; result.done === false && poll < 2; poll++) {
    validateOperation(a.universeId, result.path);
    await new Promise(resolve => setTimeout(resolve, 400));
    result = await request(`/analytics-query-api/${result.path}`, {}, deadline);
  }
  return { ...a, ...analyticsResult(result, a.universeId), granularity: a.granularity, observedAt: new Date().toISOString(), source: "Roblox Open Cloud Analytics", interpretation: "Aggregated experience data, not identifiable player-level analytics. Preserve upstream point status and units; missing data is not zero. Resume pending queries using roblox_get_analytics_operation." };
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

export async function getOpsUniverseResource(input:unknown,place=false){
 const a=place?placeReadInput.parse(input):universeReadInput.parse(input);
 if(!DEFAULT_ROBLOX_ACQUISITION_WATCHLIST.some(g=>g.universeId===a.universeId))throw Error("Experience is not in the approved watchlist.");
 const path=`/cloud/v2/universes/${a.universeId}${place?`/places/${placeReadInput.parse(input).placeId}`:''}`;
 return {universeId:a.universeId,resource:place?'place':'universe',result:await request(path,{},Date.now()+15000),observedAt:new Date().toISOString()};
}

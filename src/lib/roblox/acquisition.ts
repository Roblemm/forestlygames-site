import { unstable_cache } from "next/cache";

type RobloxPoint = { value?: unknown };
type RobloxSeries = { dataPoints?: RobloxPoint[]; breakdowns?: { dimension?: string; value?: string }[] };
type RobloxEnvelope = { done?: boolean; path?: string; response?: { values?: RobloxSeries[] }; error?: { message?: string } };

export type SourcePlaytime = { averagePlaytimeMinutes: number | null; plays: number | null };
export type AcquisitionSnapshot = {
  universeId: string;
  usersWithPlays: number | null;
  d1Retention: number | null;
  averageNewUserPlaytimeMinutes: number | null;
  sponsoredAds: SourcePlaytime;
  homeRecommendation: SourcePlaytime;
};

const API_ROOT = "https://apis.roblox.com/analytics-query-api";
const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const asNumber = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

function firstValue(payload: RobloxEnvelope): number | null { return asNumber(payload.response?.values?.[0]?.dataPoints?.[0]?.value); }
function sourceValue(payload: RobloxEnvelope, source: string): number | null {
  const series = payload.response?.values?.find((value) => value.breakdowns?.some((breakdown) => breakdown.dimension === "AcquisitionSource" && breakdown.value === source));
  return asNumber(series?.dataPoints?.[0]?.value);
}
function averageSeriesValue(payload: RobloxEnvelope, source?: string): number | null {
  const series = source ? payload.response?.values?.find((value) => value.breakdowns?.some((breakdown) => breakdown.dimension === "AcquisitionSource" && breakdown.value === source)) : payload.response?.values?.[0];
  const values = (series?.dataPoints ?? []).map((point) => asNumber(point.value)).filter((value): value is number => value != null);
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

async function queryMetric(universeId: string, key: string, input: Record<string, unknown>): Promise<RobloxEnvelope> {
  let payload: RobloxEnvelope = {};
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const request = await fetch(`${API_ROOT}/v1/universes/${universeId}/metrics`, { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": key }, body: JSON.stringify(input), cache: "no-store" });
    payload = (await request.json().catch(() => ({}))) as RobloxEnvelope;
    if (request.status === 429) {
      const retryAfter = Number(request.headers.get("retry-after"));
      await delay(Number.isFinite(retryAfter) ? retryAfter * 1000 : 700 * (attempt + 1));
      continue;
    }
    if (!request.ok || payload.error) throw new Error(payload.error?.message || `Roblox analytics request failed (${request.status}).`);
    if (payload.done !== false || !payload.path) return payload;
    for (let poll = 0; poll < 8; poll += 1) {
      await delay(400);
      const operation = await fetch(`${API_ROOT}/${payload.path}`, { headers: { "x-api-key": key }, cache: "no-store" });
      const completed = (await operation.json()) as RobloxEnvelope;
      if (completed.done) return completed;
    }
    throw new Error("Roblox analytics query is still processing. Please refresh in a moment.");
  }
  throw new Error(payload.error?.message || "Roblox rate limit is busy. Please retry in a moment.");
}

async function getAcquisitionSnapshotForRange(universeId: string, startTime: string, endTime: string, includeD1Retention: boolean): Promise<AcquisitionSnapshot> {
  const key = process.env.ROBLOX_ANALYTICS_API_KEY?.trim();
  if (!key) throw new Error("ROBLOX_ANALYTICS_API_KEY is not configured.");
  const newUserFilter = [{ dimension: "IsNewUser", values: ["New"], operation: "In" }];
  const base = { startTime, endTime, granularity: "None", filter: newUserFilter };
  // Keep a single game's requests paced as well: Roblox rate-limits the API key globally.
  const sourcePlays = await queryMetric(universeId, key, { ...base, metric: "UniqueUsersWithPlaySessions", breakdown: ["AcquisitionSource"] });
  const d1Retention = includeD1Retention
    ? await queryMetric(universeId, key, { metric: "ForwardD1Retention", granularity: "OneDay", startTime, endTime })
    : null;
  await delay(150);
  // Attribution metrics are already new-user cohorts. Do not add IsNewUser here.
  const attributionPlaytime = await queryMetric(universeId, key, { metric: "Attribution1DPlaytimePerUserInMinutes", granularity: "None", breakdown: ["AcquisitionSource"], startTime, endTime });
  await delay(150);
  const attributionTotalPlaytime = await queryMetric(universeId, key, { metric: "Attribution1DPlaytimePerUserInMinutes", granularity: "None", startTime, endTime });
  const usersWithPlays = (sourcePlays.response?.values ?? []).reduce((total, series) => total + (firstValue({ response: { values: [series] } }) ?? 0), 0);
  return {
    universeId,
    usersWithPlays,
    d1Retention: d1Retention ? averageSeriesValue(d1Retention) : null,
    averageNewUserPlaytimeMinutes: firstValue(attributionTotalPlaytime),
    sponsoredAds: { averagePlaytimeMinutes: sourceValue(attributionPlaytime, "SponsoredAds"), plays: sourceValue(sourcePlays, "SponsoredAds") },
    homeRecommendation: { averagePlaytimeMinutes: sourceValue(attributionPlaytime, "HomeRecommendation"), plays: sourceValue(sourcePlays, "HomeRecommendation") },
  };
}

const MAX_ANALYTICS_RANGE_DAYS = 1468;

function spansTwoYearsOrMore(start: Date, end: Date) {
  const twoYearsAfterStart = new Date(start);
  twoYearsAfterStart.setUTCFullYear(twoYearsAfterStart.getUTCFullYear() + 2);
  return end >= twoYearsAfterStart;
}

function weightedAverage(rows: { value: number | null; weight: number | null }[]): number | null {
  let weightedTotal = 0;
  let totalWeight = 0;
  for (const row of rows) {
    if (row.value == null || row.weight == null) continue;
    weightedTotal += row.value * row.weight;
    totalWeight += row.weight;
  }
  return totalWeight ? weightedTotal / totalWeight : null;
}

function combineSnapshots(universeId: string, snapshots: AcquisitionSnapshot[]): AcquisitionSnapshot {
  const totalPlays = snapshots.reduce((total, snapshot) => total + (snapshot.usersWithPlays ?? 0), 0);
  const source = (key: "sponsoredAds" | "homeRecommendation"): SourcePlaytime => {
    const plays = snapshots.reduce((total, snapshot) => total + (snapshot[key].plays ?? 0), 0);
    return {
      plays,
      averagePlaytimeMinutes: weightedAverage(snapshots.map((snapshot) => ({ value: snapshot[key].averagePlaytimeMinutes, weight: snapshot[key].plays }))),
    };
  };
  return {
    universeId,
    usersWithPlays: totalPlays,
    averageNewUserPlaytimeMinutes: weightedAverage(snapshots.map((snapshot) => ({ value: snapshot.averageNewUserPlaytimeMinutes, weight: snapshot.usersWithPlays }))),
    d1Retention: weightedAverage(snapshots.map((snapshot) => ({ value: snapshot.d1Retention, weight: snapshot.usersWithPlays }))),
    sponsoredAds: source("sponsoredAds"),
    homeRecommendation: source("homeRecommendation"),
  };
}

export async function getAcquisitionSnapshot(universeId: string, startTime: string, endTime: string): Promise<AcquisitionSnapshot> {
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
    throw new Error("Invalid Roblox analytics date range.");
  }
  // ForwardD1Retention only supports OneDay granularity for ranges under two years.
  const includeD1Retention = !spansTwoYearsOrMore(start, end);
  const snapshots: AcquisitionSnapshot[] = [];
  let cursor = start;
  while (cursor < end) {
    const next = new Date(cursor);
    next.setUTCDate(next.getUTCDate() + MAX_ANALYTICS_RANGE_DAYS);
    const chunkEnd = next < end ? next : end;
    snapshots.push(await getAcquisitionSnapshotForRange(universeId, cursor.toISOString(), chunkEnd.toISOString(), includeD1Retention));
    cursor = chunkEnd;
  }
  return snapshots.length === 1 ? snapshots[0] : combineSnapshots(universeId, snapshots);
}


export const getCachedAcquisitionSnapshot = unstable_cache(
  async (universeId: string, startTime: string, endTime: string) => getAcquisitionSnapshot(universeId, startTime, endTime),
  ["roblox-acquisition-snapshot"],
  { revalidate: 300 },
);

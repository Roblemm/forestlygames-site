type RobloxPoint = { value?: unknown };
type RobloxSeries = { dataPoints?: RobloxPoint[]; breakdowns?: { dimension?: string; value?: string }[] };
type RobloxEnvelope = {
  done?: boolean;
  path?: string;
  response?: { values?: RobloxSeries[] };
  error?: { message?: string };
};

export type AcquisitionSnapshot = {
  universeId: string;
  usersWithPlays: number | null;
  usersWithImpressions: number | null;
  d1Retention: number | null;
  averageNewUserPlaytimeMinutes: number | null;
  sponsoredAds: SourcePlaytime;
  homeRecommendation: SourcePlaytime;
};

export type SourcePlaytime = {
  /** The public API currently exposes source plays but not source-level playtime. */
  averagePlaytimeMinutes: number | null;
  plays: number | null;
};

const API_ROOT = "https://apis.roblox.com/analytics-query-api";

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function firstValue(payload: RobloxEnvelope): number | null {
  return asNumber(payload.response?.values?.[0]?.dataPoints?.[0]?.value);
}

function sourceValue(payload: RobloxEnvelope, source: string): number | null {
  const series = payload.response?.values?.find((value) =>
    value.breakdowns?.some((breakdown) => breakdown.dimension === "AcquisitionSource" && breakdown.value === source),
  );
  return asNumber(series?.dataPoints?.[0]?.value);
}

async function queryMetric(
  universeId: string,
  key: string,
  input: Record<string, unknown>,
): Promise<RobloxEnvelope> {
  const request = await fetch(`${API_ROOT}/v1/universes/${universeId}/metrics`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify(input),
    cache: "no-store",
  });
  const payload = (await request.json().catch(() => ({}))) as RobloxEnvelope;
  if (!request.ok || payload.error) {
    throw new Error(payload.error?.message || `Roblox analytics request failed (${request.status}).`);
  }

  if (payload.done === false && payload.path) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      const operation = await fetch(`${API_ROOT}/${payload.path}`, {
        headers: { "x-api-key": key },
        cache: "no-store",
      });
      const completed = (await operation.json()) as RobloxEnvelope;
      if (completed.done) return completed;
    }
    throw new Error("Roblox analytics query is still processing. Please refresh in a moment.");
  }
  return payload;
}

export async function getAcquisitionSnapshot(
  universeId: string,
  startTime: string,
  endTime: string,
): Promise<AcquisitionSnapshot> {
  const key = process.env.ROBLOX_ANALYTICS_API_KEY?.trim();
  if (!key) throw new Error("ROBLOX_ANALYTICS_API_KEY is not configured.");

  const newUserFilter = [{ dimension: "IsNewUser", values: ["New"], operation: "In" }];
  const base = { startTime, endTime, granularity: "None", filter: newUserFilter };
  const [plays, sourcePlays, impressions, d1Retention, averageNewUserPlaytimeMinutes] = await Promise.all([
    queryMetric(universeId, key, { ...base, metric: "UniqueUsersWithPlaySessions" }),
    queryMetric(universeId, key, { ...base, metric: "UniqueUsersWithPlaySessions", breakdown: ["AcquisitionSource"] }),
    queryMetric(universeId, key, { ...base, metric: "UniqueUsersWithImpressions" }),
    queryMetric(universeId, key, {
      metric: "ForwardD1Retention",
      granularity: "OneDay",
      startTime,
      endTime,
    }),
    queryMetric(universeId, key, { ...base, metric: "AveragePlayTimeMinutesPerDAU" }),
  ]);

  const d1Points = d1Retention.response?.values?.flatMap((series) => series.dataPoints ?? []) ?? [];
  const d1Values = d1Points.map((point) => asNumber(point.value)).filter((value): value is number => value != null);

  return {
    universeId,
    usersWithPlays: firstValue(plays),
    usersWithImpressions: firstValue(impressions),
    d1Retention: d1Values.length ? d1Values.reduce((total, value) => total + value, 0) / d1Values.length : null,
    averageNewUserPlaytimeMinutes: firstValue(averageNewUserPlaytimeMinutes),
    sponsoredAds: { averagePlaytimeMinutes: null, plays: sourceValue(sourcePlays, "SponsoredAds") },
    homeRecommendation: { averagePlaytimeMinutes: null, plays: sourceValue(sourcePlays, "HomeRecommendation") },
  };
}

import {
  ROTRENDS_DEFAULT_FIELDS,
  type FetchRotrendsGamesOptions,
  type RotrendsGamesResponse,
} from "./types";

const ROTRENDS_API_BASE = "https://portal-api.bloxbiz.com/explore/games";

/**
 * Fetch paginated game stats from the BloxBiz portal API used by rotrends.com.
 * RoTrends pages like /games/TopTrending call this endpoint client-side.
 */
export async function fetchRotrendsGames(
  opts: FetchRotrendsGamesOptions = {},
): Promise<RotrendsGamesResponse> {
  const {
    collection = "TopTrending",
    page = 1,
    pageSize = 50,
    sort = "-rank_change_week",
    fields = ROTRENDS_DEFAULT_FIELDS,
    signal,
  } = opts;

  const url = new URL(`${ROTRENDS_API_BASE}/${encodeURIComponent(collection)}`);
  url.searchParams.set("page", String(page));
  url.searchParams.set("page_size", String(pageSize));
  url.searchParams.set("sort", sort);
  url.searchParams.set("fields", fields.join(","));

  const res = await fetch(url, {
    signal,
    headers: {
      Accept: "application/json",
      "User-Agent": "ForestlyGames/rotrends-client",
    },
    next: { revalidate: 300 },
  });

  if (!res.ok) {
    throw new Error(`RoTrends API ${res.status}: ${res.statusText} (${url})`);
  }

  const json = (await res.json()) as RotrendsGamesResponse;
  if (!json.success) {
    throw new Error(json.message || "RoTrends API returned success=false");
  }

  return json;
}

/** Fetch all pages for a collection up to maxPages (default 10). */
export async function fetchAllRotrendsGames(
  opts: FetchRotrendsGamesOptions & { maxPages?: number } = {},
): Promise<RotrendsGamesResponse["data"]["games"]> {
  const maxPages = opts.maxPages ?? 10;
  const pageSize = opts.pageSize ?? 50;
  const all: RotrendsGamesResponse["data"]["games"] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const res = await fetchRotrendsGames({ ...opts, page, pageSize });
    all.push(...res.data.games);
    if (all.length >= res.data.total_count || res.data.games.length < pageSize) {
      break;
    }
  }

  return all;
}

/** Build the rotrends.com page URL for a collection + query params. */
export function rotrendsPageUrl(opts: FetchRotrendsGamesOptions = {}): string {
  const {
    collection = "TopTrending",
    page = 1,
    pageSize = 50,
    sort = "-rank_change_week",
  } = opts;
  const url = new URL(`https://rotrends.com/games/${encodeURIComponent(collection)}`);
  url.searchParams.set("page", String(page));
  url.searchParams.set("page_size", String(pageSize));
  url.searchParams.set("sort", sort);
  return url.toString();
}

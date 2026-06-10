/** RoTrends game row from the BloxBiz portal API (portal-api.bloxbiz.com). */
export type RotrendsGame = {
  game_id: number;
  place_id: number;
  game_name: string;
  icon_url?: string;
  creator_name?: string;
  created?: string;
  rank_change_week?: number;
  rank_change_day?: number;
  playing?: number;
  visits?: number;
  favorited_count?: number;
  like_ratio?: number;
  est_avg_session_duration_naive?: number;
};

export type RotrendsGamesAggregate = {
  playing_total?: number;
  visits_total?: number;
  favorited_count_total?: number;
  playing_avg?: number | null;
  visits_avg?: number | null;
  favorited_count_avg?: number | null;
  like_ratio_avg?: number | null;
  est_avg_session_duration_naive_avg?: number | null;
};

export type RotrendsGamesResponse = {
  success: boolean;
  message: string;
  data: {
    games: RotrendsGame[];
    aggregate: RotrendsGamesAggregate;
    total_count: number;
  };
};

/** Known RoTrends collection slugs used in /games/{collection} URLs. */
export const ROTRENDS_COLLECTIONS = ["TopTrending", "all"] as const;

export type RotrendsCollection = (typeof ROTRENDS_COLLECTIONS)[number];

/** Fields RoTrends commonly requests from the explore API. */
export const ROTRENDS_DEFAULT_FIELDS = [
  "created",
  "creator_name",
  "est_avg_session_duration_naive",
  "favorited_count",
  "game_name",
  "icon_url",
  "like_ratio",
  "place_id",
  "playing",
  "rank_change_week",
  "visits",
] as const;

export type RotrendsField = (typeof ROTRENDS_DEFAULT_FIELDS)[number] | string;

export type FetchRotrendsGamesOptions = {
  collection?: RotrendsCollection | string;
  page?: number;
  pageSize?: number;
  sort?: string;
  fields?: readonly RotrendsField[];
  signal?: AbortSignal;
};

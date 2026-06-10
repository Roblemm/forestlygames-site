/**
 * Fetch RoTrends game stats via the BloxBiz portal API (same source as rotrends.com).
 *
 * Examples:
 *   npm run rotrends:fetch
 *   npm run rotrends:fetch -- --collection TopTrending --page 1 --page-size 50 --sort -rank_change_week
 *   npm run rotrends:fetch -- --collection all --sort -playing --format csv --out trending.csv
 *   npm run rotrends:fetch -- --all-pages --max-pages 5
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { fetchAllRotrendsGames, fetchRotrendsGames } from "@/lib/rotrends/client";
import type { RotrendsGame } from "@/lib/rotrends/types";

type OutputFormat = "json" | "csv" | "table";

function parseArgs(argv: string[]) {
  const get = (flag: string, fallback?: string) => {
    const idx = argv.indexOf(flag);
    if (idx === -1) return fallback;
    return argv[idx + 1] ?? fallback;
  };
  const has = (flag: string) => argv.includes(flag);

  return {
    collection: get("--collection", "TopTrending")!,
    page: Number.parseInt(get("--page", "1")!, 10),
    pageSize: Number.parseInt(get("--page-size", "50")!, 10),
    sort: get("--sort", "-rank_change_week")!,
    format: (get("--format", "table") as OutputFormat) ?? "table",
    out: get("--out"),
    allPages: has("--all-pages"),
    maxPages: Number.parseInt(get("--max-pages", "10")!, 10),
  };
}

function formatNumber(n: number | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  return new Intl.NumberFormat("en-US").format(n);
}

function formatPercent(ratio: number | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return "";
  return `${(ratio * 100).toFixed(1)}%`;
}

function formatDuration(seconds: number | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

function gamesToCsv(games: RotrendsGame[]): string {
  const headers = [
    "rank",
    "game_name",
    "creator_name",
    "place_id",
    "game_id",
    "rank_change_week",
    "playing",
    "visits",
    "favorited_count",
    "like_ratio",
    "avg_session_seconds",
    "created",
    "icon_url",
  ];
  const rows = games.map((g, i) =>
    [
      i + 1,
      g.game_name,
      g.creator_name ?? "",
      g.place_id,
      g.game_id,
      g.rank_change_week ?? "",
      g.playing ?? "",
      g.visits ?? "",
      g.favorited_count ?? "",
      g.like_ratio ?? "",
      g.est_avg_session_duration_naive ?? "",
      g.created ?? "",
      g.icon_url ?? "",
    ]
      .map((v) => {
        const s = String(v);
        return s.includes(",") || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
      })
      .join(","),
  );
  return [headers.join(","), ...rows].join("\n");
}

function printTable(games: RotrendsGame[]) {
  for (const [i, g] of games.entries()) {
    const rank = String(i + 1).padStart(2, " ");
    const name = g.game_name.length > 42 ? `${g.game_name.slice(0, 40)}…` : g.game_name;
    const creator = (g.creator_name ?? "—").slice(0, 24);
    const shift =
      g.rank_change_week != null
        ? `${g.rank_change_week >= 0 ? "+" : ""}${formatNumber(g.rank_change_week)}`
        : "—";
    const ccu = formatNumber(g.playing) || "—";
    const visits = formatNumber(g.visits) || "—";
    const rating = formatPercent(g.like_ratio) || "—";
    console.log(
      `${rank}. ${name.padEnd(42)} | ${creator.padEnd(24)} | shift ${shift.padStart(8)} | CCU ${ccu.padStart(10)} | visits ${visits.padStart(14)} | rating ${rating}`,
    );
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const games = args.allPages
    ? await fetchAllRotrendsGames({
        collection: args.collection,
        pageSize: args.pageSize,
        sort: args.sort,
        maxPages: args.maxPages,
      })
    : (await fetchRotrendsGames({
        collection: args.collection,
        page: args.page,
        pageSize: args.pageSize,
        sort: args.sort,
      })).data.games;

  if (args.format === "json") {
    const payload = JSON.stringify(games, null, 2);
    if (args.out) {
      writeFileSync(resolve(args.out), payload, "utf8");
      console.log(`Wrote ${games.length} games to ${args.out}`);
    } else {
      console.log(payload);
    }
    return;
  }

  if (args.format === "csv") {
    const payload = gamesToCsv(games);
    if (args.out) {
      writeFileSync(resolve(args.out), payload, "utf8");
      console.log(`Wrote ${games.length} games to ${args.out}`);
    } else {
      console.log(payload);
    }
    return;
  }

  console.log(`RoTrends ${args.collection} — ${games.length} games (sort: ${args.sort})\n`);
  printTable(games);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

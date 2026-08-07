"use client";

import { useEffect, useMemo, useState } from "react";

import {
  DEFAULT_ROBLOX_ACQUISITION_WATCHLIST,
  type RobloxAcquisitionWatchlistGame,
} from "@/lib/roblox/acquisition-watchlist";

type Game = RobloxAcquisitionWatchlistGame;
type SourcePlaytime = { averagePlaytimeMinutes: number | null; plays: number | null };
type Snapshot = {
  universeId: string;
  usersWithPlays: number | null;
  d1Retention: number | null;
  averageNewUserPlaytimeMinutes: number | null;
  sponsoredAds: SourcePlaytime;
  homeRecommendation: SourcePlaytime;
};
type SortKey = "name" | "usersWithPlays" | "d1Retention" | "averageNewUserPlaytimeMinutes" | "sponsoredAds" | "homeRecommendation" | "sponsoredAdsPlays" | "homeRecommendationPlays";

const STORAGE_KEY = "forestly:acquisition-games:v2";
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function isoDay(date: Date) { return date.toISOString().slice(0, 10); }
function completedDataEnd() {
  const end = new Date();
  end.setUTCDate(end.getUTCDate() - 2);
  return end;
}
function rangeForDays(days: number) {
  const end = completedDataEnd();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { start: isoDay(start), end: isoDay(end) };
}
const MAX_ROBLOX_ANALYTICS_RETENTION_DAYS = 1468;
function rangeForAnalyticsMaximum() {
  const end = completedDataEnd();
  // Roblox calculates retention against today, while this dashboard ends two
  // completed UTC days earlier. That leaves a small safety margin on the max range.
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - MAX_ROBLOX_ANALYTICS_RETENTION_DAYS);
  return { start: isoDay(start), end: isoDay(end) };
}
function apiEndDate(inclusiveEnd: string) {
  const end = new Date(`${inclusiveEnd}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  return isoDay(end);
}
function spansTwoYearsOrMore(start: string, end: string) {
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  const twoYearsAfterStart = new Date(startDate);
  twoYearsAfterStart.setUTCFullYear(twoYearsAfterStart.getUTCFullYear() + 2);
  return endDate >= twoYearsAfterStart;
}
function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timeout = window.setTimeout(finish, milliseconds);
    function finish() {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    signal.addEventListener("abort", finish, { once: true });
  });
}
function isRobloxBusy(message: string) {
  return /\b429\b|rate limit|rate-limited|rate limited|busy/i.test(message);
}
function formatCount(value: number | null) { return value == null ? "—" : number.format(value); }
function formatPercent(value: number | null) { return value == null ? "—" : `${(value * 100).toFixed(1)}%`; }
function formatMinutes(value: number | null) {
  if (value == null) return "—";
  return value < 1 ? `${Math.round(value * 60)} sec` : `${value.toFixed(value >= 10 ? 0 : 1)} min`;
}

export function AcquisitionComparison() {
  const range = rangeForDays(28);
  const [games, setGames] = useState<Game[]>([...DEFAULT_ROBLOX_ACQUISITION_WATCHLIST]);
  const [start, setStart] = useState(range.start);
  const [end, setEnd] = useState(range.end);
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newUniverseId, setNewUniverseId] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("averageNewUserPlaytimeMinutes");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) setGames(JSON.parse(stored) as Game[]);
    } catch { /* Keep the supplied game watchlist when storage is unavailable. */ }
  }, []);

  useEffect(() => {
    if (!games.length) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setRetryNotice(null);
    setSnapshots({});
    void (async () => {
      const failures: string[] = [];
      const retrying = new Map<string, string>();
      const queue = games.map((game) => ({ game, attempts: 0, retryAt: 0 }));
      while (queue.length) {
        if (controller.signal.aborted) return;
        const now = Date.now();
        const nextIndex = queue.findIndex((item) => item.retryAt <= now);
        if (nextIndex === -1) {
          const nextRetryAt = Math.min(...queue.map((item) => item.retryAt));
          await wait(nextRetryAt - now, controller.signal);
          continue;
        }
        const item = queue.splice(nextIndex, 1)[0];
        if (!item) continue;
        const { game } = item;
        const params = new URLSearchParams({ universes: game.universeId, start, end: apiEndDate(end) });
        try {
          const response = await fetch(`/api/admin/roblox-acquisition?${params}`, { signal: controller.signal });
          const payload = (await response.json()) as { snapshots?: Snapshot[]; error?: string };
          if (!response.ok) throw new Error(payload.error || "Could not load acquisition analytics.");
          const snapshot = payload.snapshots?.[0];
          if (snapshot) setSnapshots((current) => ({ ...current, [snapshot.universeId]: snapshot }));
          retrying.delete(game.universeId);
          setRetryNotice(retrying.size ? Array.from(retrying.values()).join(" ") : null);
        } catch (reason) {
          if (controller.signal.aborted) return;
          const message = reason instanceof Error ? reason.message : "Could not load.";
          if (isRobloxBusy(message)) {
            const attempts = item.attempts + 1;
            const retryDelay = Math.min(60_000, 2_000 * 2 ** Math.min(attempts - 1, 5));
            retrying.set(game.universeId, `${game.name} is busy at Roblox; retrying automatically.`);
            setRetryNotice(Array.from(retrying.values()).join(" "));
            queue.push({ game, attempts, retryAt: Date.now() + retryDelay });
          } else {
            failures.push(`${game.name}: ${message}`);
          }
        }
      }
      if (!controller.signal.aborted) {
        setRetryNotice(null);
        setError(failures.length ? `${failures.length} game${failures.length === 1 ? "" : "s"} could not load. ${failures.join(" ")}` : null);
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [games, start, end]);

  const rows = useMemo(() => {
    const valueFor = (snapshot: Snapshot | undefined, game: Game): number | string | null => {
      if (sortKey === "name") return game.name;
      if (!snapshot) return null;
      if (sortKey === "sponsoredAds") return snapshot.sponsoredAds.averagePlaytimeMinutes;
      if (sortKey === "homeRecommendation") return snapshot.homeRecommendation.averagePlaytimeMinutes;
      if (sortKey === "sponsoredAdsPlays") return snapshot.sponsoredAds.plays;
      if (sortKey === "homeRecommendationPlays") return snapshot.homeRecommendation.plays;
      return snapshot[sortKey];
    };
    return games.map((game) => ({ game, snapshot: snapshots[game.universeId] })).sort((a, b) => {
      const aValue = valueFor(a.snapshot, a.game);
      const bValue = valueFor(b.snapshot, b.game);
      if (aValue == null || bValue == null) return aValue == null && bValue == null ? a.game.name.localeCompare(b.game.name) : aValue == null ? 1 : -1;
      const comparison = typeof aValue === "string" && typeof bValue === "string" ? aValue.localeCompare(bValue) : Number(aValue) - Number(bValue);
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [games, snapshots, sortDirection, sortKey]);
  const showD1Retention = !spansTwoYearsOrMore(start, end);

  function updateGames(nextGames: Game[]) {
    setGames(nextGames);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextGames));
  }
  function addGame(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    const universeId = newUniverseId.trim();
    if (!name || !/^\d{4,20}$/.test(universeId) || games.some((game) => game.universeId === universeId)) return;
    updateGames([...games, { name, universeId }]);
    setNewName("");
    setNewUniverseId("");
  }
  function changeSort(nextKey: SortKey) {
    if (nextKey === sortKey) setSortDirection((direction) => direction === "asc" ? "desc" : "asc");
    else { setSortKey(nextKey); setSortDirection(nextKey === "name" ? "asc" : "desc"); }
  }

  const quickRanges = [
    { label: "Last 7", range: () => rangeForDays(7) },
    { label: "Last 14", range: () => rangeForDays(14) },
    { label: "Last 28", range: () => rangeForDays(28) },
    { label: "All time (4y max)", range: rangeForAnalyticsMaximum },
  ];

  return <section className="space-y-6">
    <div className="rounded-[24px] border border-emerald-300/15 bg-[linear-gradient(135deg,rgba(16,185,129,0.12),rgba(9,9,11,0.28)_50%,rgba(56,189,248,0.08))] p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-emerald-300">New-user funnel</p><p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-400">A clean side-by-side view of the acquisition signals that matter. Your watchlist is saved in this browser; Roblox data is requested only from the protected server route.</p></div>
        <div className="flex flex-wrap items-end gap-2 text-sm"><div className="flex flex-col gap-1"><span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Quick range</span><div className="flex rounded-lg border border-white/10 bg-zinc-950/70 p-0.5">{quickRanges.map((quickRange) => { const next = quickRange.range(); const active = start === next.start && end === next.end; return <button key={quickRange.label} type="button" onClick={() => { setStart(next.start); setEnd(next.end); }} className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${active ? "bg-emerald-400/15 text-emerald-100" : "text-zinc-400 hover:text-zinc-100"}`}>{quickRange.label}</button>; })}</div></div><label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">From<input value={start} onChange={(event) => setStart(event.target.value)} type="date" className="rounded-lg border border-white/10 bg-zinc-950/70 px-3 py-2 text-sm font-medium normal-case tracking-normal text-zinc-100" /></label><label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">To<input value={end} min={start} onChange={(event) => setEnd(event.target.value)} type="date" className="rounded-lg border border-white/10 bg-zinc-950/70 px-3 py-2 text-sm font-medium normal-case tracking-normal text-zinc-100" /></label></div>
      </div>
    </div>
    <form onSubmit={addGame} className="flex flex-wrap items-end gap-2 rounded-2xl border border-white/8 bg-zinc-950/35 p-3"><label className="min-w-[11rem] flex-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Game name<input required value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. Forest Run" className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-medium normal-case tracking-normal text-zinc-100 placeholder:text-zinc-600" /></label><label className="min-w-[11rem] flex-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Universe ID<input required pattern="[0-9]{4,20}" value={newUniverseId} onChange={(event) => setNewUniverseId(event.target.value)} placeholder="1234567890" className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm font-medium normal-case tracking-normal text-zinc-100 placeholder:text-zinc-600" /></label><button className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-100 transition hover:bg-emerald-400/20">Add game</button></form>
    {retryNotice ? <p role="status" className="rounded-xl border border-amber-300/25 bg-amber-950/25 px-4 py-3 text-sm text-amber-100">{retryNotice}</p> : null}
    {error ? <p className="rounded-xl border border-rose-400/25 bg-rose-950/25 px-4 py-3 text-sm text-rose-200">{error}</p> : null}
    <div className="overflow-x-auto rounded-[22px] border border-white/8 bg-zinc-950/35"><table className="min-w-[1260px] w-full text-left"><thead className="border-b border-white/8 bg-white/[0.025] text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500"><tr><SortHeader label="Game" sortKey="name" active={sortKey} direction={sortDirection} onSort={changeSort} align="left" /><SortHeader label="Users with plays" sortKey="usersWithPlays" active={sortKey} direction={sortDirection} onSort={changeSort} /><SortHeader label="Ad plays" sortKey="sponsoredAdsPlays" active={sortKey} direction={sortDirection} onSort={changeSort} /><SortHeader label="Home plays" sortKey="homeRecommendationPlays" active={sortKey} direction={sortDirection} onSort={changeSort} /><SortHeader label="Avg total playtime" sortKey="averageNewUserPlaytimeMinutes" active={sortKey} direction={sortDirection} onSort={changeSort} /><SortHeader label="Avg playtime · Ads" sortKey="sponsoredAds" active={sortKey} direction={sortDirection} onSort={changeSort} /><SortHeader label="Avg playtime · Home Rec" sortKey="homeRecommendation" active={sortKey} direction={sortDirection} onSort={changeSort} />{showD1Retention ? <SortHeader label="D1 retention" sortKey="d1Retention" active={sortKey} direction={sortDirection} onSort={changeSort} /> : null}<th className="w-12 px-3 py-4"><span className="sr-only">Remove</span></th></tr></thead><tbody className="divide-y divide-white/[0.06]">{rows.map(({ game, snapshot }) => <tr key={game.universeId} className={`group transition hover:bg-emerald-400/[0.035] ${snapshot?.usersWithPlays != null && snapshot.usersWithPlays < 100 ? "bg-rose-500/[0.07]" : ""}`}><td className="px-5 py-4"><p className="font-semibold text-zinc-100">{game.name}</p><p className="mt-0.5 font-mono text-[11px] text-zinc-600">{game.universeId}</p></td><Metric value={formatCount(snapshot?.usersWithPlays ?? null)} loading={loading && !snapshot} emphasis /><Metric value={formatCount(snapshot?.sponsoredAds.plays ?? null)} loading={loading && !snapshot} /><Metric value={formatCount(snapshot?.homeRecommendation.plays ?? null)} loading={loading && !snapshot} /><Metric value={formatMinutes(snapshot?.averageNewUserPlaytimeMinutes ?? null)} loading={loading && !snapshot} /><SourcePlaytimeMetric source={snapshot?.sponsoredAds} loading={loading && !snapshot} /><SourcePlaytimeMetric source={snapshot?.homeRecommendation} loading={loading && !snapshot} />{showD1Retention ? <Metric value={formatPercent(snapshot?.d1Retention ?? null)} loading={loading && !snapshot} /> : null}<td className="px-3 py-4 text-right"><button onClick={() => updateGames(games.filter((item) => item.universeId !== game.universeId))} className="rounded-md px-2 py-1 text-xs text-zinc-600 opacity-0 transition hover:bg-rose-400/10 hover:text-rose-300 group-hover:opacity-100" aria-label={`Remove ${game.name}`}>×</button></td></tr>)}{!rows.length ? <tr><td colSpan={showD1Retention ? 9 : 8} className="px-5 py-12 text-center text-sm text-zinc-500">Add a game universe to begin comparing acquisition.</td></tr> : null}</tbody></table></div>
    <p className="text-xs leading-5 text-zinc-500">Click any column heading to sort. Rows with fewer than 100 total plays are tinted red. Playtime is 1D cumulative acquisition-cohort playtime per user; source playtime cells include their source play count below the value.{showD1Retention ? "" : " D1 retention is unavailable from Roblox for ranges of two years or more."}</p>
  </section>;
}

function Metric({ value, loading, emphasis = false }: { value: string; loading: boolean; emphasis?: boolean }) {
  return <td className={`px-5 py-4 text-right text-sm font-semibold tabular-nums ${emphasis ? "text-emerald-200" : "text-zinc-200"}`}>{loading ? <span className="inline-block h-4 w-14 animate-pulse rounded bg-zinc-800/90" /> : value}</td>;
}
function SortHeader({ label, sortKey, active, direction, onSort, align = "right" }: { label: string; sortKey: SortKey; active: SortKey; direction: "asc" | "desc"; onSort: (key: SortKey) => void; align?: "left" | "right" }) {
  const isActive = active === sortKey;
  return <th className={`px-5 py-3 ${align === "right" ? "text-right" : "text-left"}`}><button type="button" onClick={() => onSort(sortKey)} className={`inline-flex items-center gap-1 transition hover:text-zinc-200 ${isActive ? "text-emerald-300" : ""}`}>{label}<span aria-hidden="true">{isActive ? direction === "asc" ? "↑" : "↓" : "↕"}</span></button></th>;
}
function SourcePlaytimeMetric({ source, loading }: { source: SourcePlaytime | undefined; loading: boolean }) {
  const tooFew = source?.plays != null && source.plays < 100;
  const tooltip = source?.plays == null ? "Source plays unavailable" : tooFew ? `Too few data points — ${number.format(source.plays)} plays` : `${number.format(source.plays)} plays`;
  return <td className="px-5 py-3 text-right tabular-nums"><span title={tooltip} className={`cursor-help text-sm font-semibold ${tooFew ? "text-rose-300" : "text-zinc-200"}`}>{loading ? <span className="inline-block h-4 w-14 animate-pulse rounded bg-zinc-800/90" /> : formatMinutes(source?.averagePlaytimeMinutes ?? null)}</span>{!loading && source?.plays != null ? <span className={`mt-1 block text-[11px] font-medium ${tooFew ? "text-rose-300/80" : "text-zinc-500"}`}>{formatCount(source.plays)} plays</span> : null}</td>;
}

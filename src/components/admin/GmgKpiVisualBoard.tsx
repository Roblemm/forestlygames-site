"use client";

import { formatUsd } from "@/lib/format-money";

export type GmgKpiVisualProps = {
  cap: number;
  coffeePaidSoFar: number;
  budgetedGamesUsd: number;
  unallocatedToGames: number;
  leftAfterCoffeePayouts: number;
  leftAfterProjectBudgets: number;
  leftAfterDetailedCommitments: number;
  paidAllSourcesSoFar: number;
  coffeePaidSourceConfigured: boolean;
};

function clampPct(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

function pct(amount: number, cap: number) {
  return cap > 0 ? clampPct((amount / cap) * 100) : 0;
}

function segmentWidth(amount: number, denominator: number) {
  return denominator > 0 ? `${Math.max(0, (amount / denominator) * 100)}%` : "0%";
}

function SegmentLegend({
  color,
  label,
  value,
  sub,
}: {
  color: string;
  label: string;
  value: number;
  sub?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-zinc-800/80 bg-zinc-950/45 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${color}`} />
        <p className="truncate text-xs font-medium text-zinc-300">{label}</p>
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums text-white">{formatUsd(value)}</p>
      {sub ? <p className="mt-0.5 text-[11px] leading-snug text-zinc-600">{sub}</p> : null}
    </div>
  );
}

export function GmgKpiVisualBoard({
  cap,
  coffeePaidSoFar,
  budgetedGamesUsd,
  unallocatedToGames,
  leftAfterCoffeePayouts,
  leftAfterProjectBudgets,
  leftAfterDetailedCommitments,
  paidAllSourcesSoFar,
  coffeePaidSourceConfigured,
}: GmgKpiVisualProps) {
  const committedTotal = Math.max(0, cap - leftAfterDetailedCommitments);
  const paid = Math.max(0, paidAllSourcesSoFar);
  const unpaidCommitted = Math.max(0, committedTotal - paid);
  const budgeted = Math.max(0, budgetedGamesUsd);
  const budgetedUnused = Math.max(0, budgeted - committedTotal);
  const unallocated = Math.max(0, unallocatedToGames);
  const overBudgeted = Math.max(0, budgeted - cap);
  const overCommitted = Math.max(0, committedTotal - budgeted);
  const allocationTotal = Math.max(cap, paid + unpaidCommitted + budgetedUnused + unallocated, 1);
  const assigned = Math.min(cap, budgeted);

  return (
    <div className="space-y-5">
      {!coffeePaidSourceConfigured ? (
        <p className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-200/90">
          Set <code className="rounded bg-black/30 px-1 text-xs">gmg_cap_paid_source_account</code> in{" "}
          <code className="rounded bg-black/30 px-1 text-xs">budget_settings</code> to the exact payment method for Coffee&apos;s pool.
        </p>
      ) : null}

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/45 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">PartnerStudio cap allocation</p>
            <h3 className="mt-1 text-2xl font-semibold tabular-nums text-white">{formatUsd(cap)}</h3>
            <p className="mt-1 max-w-2xl text-sm text-zinc-500">
              Paid and open commitments sit inside the budgeted game envelope. Unallocated is the part of the cap not assigned to game budgets.
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Unallocated</p>
            <p className="text-2xl font-semibold tabular-nums text-emerald-200">{formatUsd(unallocated)}</p>
            <p className="text-xs text-zinc-500">{pct(unallocated, cap).toFixed(0)}% of cap</p>
          </div>
        </div>

        <div
          className="mt-5 flex h-5 overflow-hidden rounded-full bg-zinc-800 ring-1 ring-zinc-700/80"
          title={[
            `Paid: ${formatUsd(paid)}`,
            `Open commitments: ${formatUsd(unpaidCommitted)}`,
            `Budgeted but not committed: ${formatUsd(budgetedUnused)}`,
            `Unallocated: ${formatUsd(unallocated)}`,
          ].join(" | ")}
        >
          <div className="h-full bg-emerald-500" style={{ width: segmentWidth(paid, allocationTotal) }} />
          <div className="h-full bg-violet-500" style={{ width: segmentWidth(unpaidCommitted, allocationTotal) }} />
          <div className="h-full bg-amber-500" style={{ width: segmentWidth(budgetedUnused, allocationTotal) }} />
          <div className="h-full bg-slate-500" style={{ width: segmentWidth(unallocated, allocationTotal) }} />
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <SegmentLegend color="bg-emerald-500" label="Paid" value={paid} sub="All recorded payments" />
          <SegmentLegend color="bg-violet-500" label="Open commitments" value={unpaidCommitted} sub="Non-cancelled, not yet paid" />
          <SegmentLegend color="bg-amber-500" label="Budget left to assign" value={budgetedUnused} sub="Budgeted but not committed" />
          <SegmentLegend color="bg-slate-500" label="Unallocated" value={unallocated} sub="Cap not budgeted to games" />
        </div>

        <div className="mt-4 grid gap-3 border-t border-zinc-800/80 pt-4 text-sm md:grid-cols-3">
          <div>
            <p className="text-zinc-500">Game budgets assigned</p>
            <p className="mt-0.5 font-medium tabular-nums text-zinc-100">{formatUsd(assigned)}</p>
          </div>
          <div>
            <p className="text-zinc-500">Coffee paid</p>
            <p className="mt-0.5 font-medium tabular-nums text-rose-300">{formatUsd(coffeePaidSoFar)}</p>
          </div>
          <div>
            <p className="text-zinc-500">Room after Coffee payouts</p>
            <p className="mt-0.5 font-medium tabular-nums text-zinc-100">{formatUsd(leftAfterCoffeePayouts)}</p>
          </div>
        </div>

        {overBudgeted > 0 || overCommitted > 0 ? (
          <div className="mt-4 rounded-lg border border-amber-700/50 bg-amber-950/25 px-3 py-2 text-sm text-amber-100/90">
            {overBudgeted > 0 ? <span>Game budgets exceed cap by {formatUsd(overBudgeted)}. </span> : null}
            {overCommitted > 0 ? <span>Commitments exceed game budgets by {formatUsd(overCommitted)}.</span> : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/35 p-3">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Budget headroom</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-white">{formatUsd(leftAfterProjectBudgets)}</p>
          <p className="mt-1 text-xs text-zinc-600">Cap minus game USD budgets.</p>
        </div>
        <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/35 p-3">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Commitment headroom</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-white">{formatUsd(leftAfterDetailedCommitments)}</p>
          <p className="mt-1 text-xs text-zinc-600">Cap minus non-cancelled commitment totals.</p>
        </div>
      </div>
    </div>
  );
}

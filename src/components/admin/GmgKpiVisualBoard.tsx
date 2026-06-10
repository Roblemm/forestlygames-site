"use client";

import { OpsShowDetails } from "@/components/admin/ops-ui/OpsShowDetails";
import { PartnerStudio_LABELS, gmgBudgetTitle } from "@/lib/ops/ui-copy";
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
          Coffee paid tracking is not set up yet. An admin can configure this in Settings.
        </p>
      ) : null}

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/45 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Moonlit Studio</p>
            <h3 className="mt-1 text-2xl font-semibold tabular-nums text-white">{gmgBudgetTitle(formatUsd(cap))}</h3>
            <p className="mt-1 max-w-2xl text-sm text-zinc-500">
              How much of the PartnerStudio budget is assigned to games, paid out, or still free.
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">{PartnerStudio_LABELS.freeBudget}</p>
            <p className="text-2xl font-semibold tabular-nums text-emerald-200">{formatUsd(unallocated)}</p>
            <p className="text-xs text-zinc-500">{pct(unallocated, cap).toFixed(0)}% of budget</p>
          </div>
        </div>

        <div
          className="mt-5 flex h-5 overflow-hidden rounded-full bg-zinc-800 ring-1 ring-zinc-700/80"
          title={[
            `${PartnerStudio_LABELS.paid}: ${formatUsd(paid)}`,
            `${PartnerStudio_LABELS.stillOwe}: ${formatUsd(unpaidCommitted)}`,
            `${PartnerStudio_LABELS.notAssignedToGames}: ${formatUsd(budgetedUnused)}`,
            `${PartnerStudio_LABELS.freeBudget}: ${formatUsd(unallocated)}`,
          ].join(" | ")}
        >
          <div className="h-full bg-emerald-500" style={{ width: segmentWidth(paid, allocationTotal) }} />
          <div className="h-full bg-violet-500" style={{ width: segmentWidth(unpaidCommitted, allocationTotal) }} />
          <div className="h-full bg-amber-500" style={{ width: segmentWidth(budgetedUnused, allocationTotal) }} />
          <div className="h-full bg-slate-500" style={{ width: segmentWidth(unallocated, allocationTotal) }} />
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <SegmentLegend color="bg-emerald-500" label={PartnerStudio_LABELS.paid} value={paid} />
          <SegmentLegend color="bg-violet-500" label={PartnerStudio_LABELS.stillOwe} value={unpaidCommitted} />
          <SegmentLegend color="bg-amber-500" label={PartnerStudio_LABELS.notAssignedToGames} value={budgetedUnused} />
          <SegmentLegend color="bg-slate-500" label={PartnerStudio_LABELS.freeBudget} value={unallocated} />
        </div>

        <OpsShowDetails summary={PartnerStudio_LABELS.showBudgetDetails} className="mt-4 border-0 bg-transparent">
          <div className="grid gap-3 border-t border-zinc-800/80 pt-4 text-sm md:grid-cols-3">
            <div>
              <p className="text-zinc-500">{PartnerStudio_LABELS.gameBudgetsAssigned}</p>
              <p className="mt-0.5 font-medium tabular-nums text-zinc-100">{formatUsd(assigned)}</p>
            </div>
            <div>
              <p className="text-zinc-500">{PartnerStudio_LABELS.coffeePaid}</p>
              <p className="mt-0.5 font-medium tabular-nums text-rose-300">{formatUsd(coffeePaidSoFar)}</p>
            </div>
            <div>
              <p className="text-zinc-500">{PartnerStudio_LABELS.roomAfterCoffee}</p>
              <p className="mt-0.5 font-medium tabular-nums text-zinc-100">{formatUsd(leftAfterCoffeePayouts)}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/35 p-3">
              <p className="text-xs font-medium text-zinc-500">{PartnerStudio_LABELS.leftAfterGameBudgets}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-white">{formatUsd(leftAfterProjectBudgets)}</p>
            </div>
            <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/35 p-3">
              <p className="text-xs font-medium text-zinc-500">{PartnerStudio_LABELS.leftAfterMoneyOwed}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-white">{formatUsd(leftAfterDetailedCommitments)}</p>
            </div>
          </div>
        </OpsShowDetails>

        {overBudgeted > 0 || overCommitted > 0 ? (
          <div className="mt-4 rounded-lg border border-amber-700/50 bg-amber-950/25 px-3 py-2 text-sm text-amber-100/90">
            {overBudgeted > 0 ? <span>Game budgets exceed cap by {formatUsd(overBudgeted)}. </span> : null}
            {overCommitted > 0 ? <span>Money owed exceeds game budgets by {formatUsd(overCommitted)}.</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

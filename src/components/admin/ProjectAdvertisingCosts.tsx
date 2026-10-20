import Link from "next/link";
import type { AdvertisingGameCost } from "@/lib/budget/advertising";

export function ProjectAdvertisingCosts({ rows, canViewLedger }: {
  rows: AdvertisingGameCost[];
  canViewLedger: boolean;
}) {
  const reportView = rows.some((row) => row.reportView === "Default") ? "Default" : "AllUsers";
  const costs = rows.filter((row) => row.reportView === reportView);
  if (!costs.length) return null;
  const format = (amount: string | null, unit: string) => amount == null ? "—" :
    `${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`;
  return (
    <section className="rounded-xl border border-amber-300/15 bg-amber-300/[0.025] p-5" aria-labelledby="project-ad-costs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200/70">Game cost history</p>
          <h2 id="project-ad-costs" className="mt-1 text-xl font-semibold text-white">Reported advertising</h2>
        </div>
        {canViewLedger ? <Link href="/admin/advertising" className="text-sm text-emerald-300 hover:text-emerald-200">Open Advertising ↗</Link> : null}
      </div>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-zinc-400">Funding source unknown. These reported costs are kept outside the budget and payment totals above. They do not create another payment or change the agreed funding position.</p>
      <p className="mt-2 text-xs leading-5 text-zinc-500">{reportView === "Default" ? "Account Default report" : "Individual All users report"}. Account Default and All users views can differ and overlap; only one view is shown here. Before/after amounts use the reporting cutoff as a comparison date; they do not establish a funding agreement.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {costs.map((cost) => <div key={`${cost.sourceAccountId}:${cost.universeId}:${cost.currency}`} className="rounded-lg border border-white/5 bg-black/15 px-4 py-3">
          <p className="text-lg font-semibold tabular-nums text-amber-100">{format(cost.amount, cost.currency)}</p>
          <dl className="mt-2 space-y-1 text-xs text-zinc-500">
            <div className="flex justify-between gap-3"><dt>Before cutoff</dt><dd className="tabular-nums text-zinc-300">{format(cost.historicalAmount, cost.currency)}</dd></div>
            <div className="flex justify-between gap-3"><dt>Since cutoff</dt><dd className="tabular-nums text-zinc-300">{format(cost.sinceResetAmount, cost.currency)}</dd></div>
          </dl>
        </div>)}
      </div>
    </section>
  );
}

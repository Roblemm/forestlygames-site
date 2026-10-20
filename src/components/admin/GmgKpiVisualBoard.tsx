"use client";
import Link from "next/link";
import { studioOverviewTotals, studioBudgetState } from "@/lib/budget/studio-overview";
import { cents } from "@/lib/budget/money";
import type { GmgFunding } from "@/lib/budget/funding";
import { formatUsd } from "@/lib/format-money";
import { GmgFundingPanel } from "./GmgFundingPanel";
import { OpsShowDetails } from "./ops-ui/OpsShowDetails";

export type GmgKpiVisualProps = {
  remainingGameReservations: number;
  preview?: boolean;
  cap: number;
  funding?: GmgFunding;
  fundingReceivedVerified?: boolean;
  coffeePaidSoFar: number;
  budgetedGamesUsd: number;
  unallocatedToGames: number;
  leftAfterCoffeePayouts: number;
  leftAfterProjectBudgets: number;
  leftAfterDetailedCommitments: number;
  paidAllSourcesSoFar: number;
  coffeePaidSourceConfigured: boolean;
  approvedUnpaid: number;
  plannedUnpaid: number;
  overpaid: number;
  excessPayments?: Array<{id:string;projectId:string;projectName:string;person:string;agreed:number;paid:number;excess:number}>;
  categories: Array<{label:string;paid:number;approved:number;planned:number;total:number}>;
};

export function GmgKpiVisualBoard(p: GmgKpiVisualProps) {
  const unknown = p.fundingReceivedVerified === false || p.funding?.fundingReceivedTotal === null;
  // Funding metadata is the authority even while a cached KPI result refreshes.
  const cap = p.funding?.fundingReceivedTotal == null ? p.cap : Number(p.funding.fundingReceivedTotal);
  const {paid,owed,planned,future} = studioOverviewTotals(p.categories,p.remainingGameReservations);
  const cash = (cents(cap)-cents(paid))/100;
  const available = (cents(cash)-cents(owed)-cents(future))/100;
  const state = studioBudgetState(paid,owed,future,cap);
  const gap = p.funding?.reconciliation;
  const rows = (items:Array<[string,number]>) => <dl className="mt-4 space-y-3 text-sm">{items.map(([label,amount]) => <div key={label} className="flex flex-wrap justify-between gap-3"><dt className="text-zinc-400">{label}</dt><dd className="font-medium tabular-nums text-zinc-100">{formatUsd(amount)}</dd></div>)}</dl>;

  return <div className="space-y-4">
    {p.funding && <GmgFundingPanel funding={p.funding} variant="budget-summary"/>}
    <div className={`grid gap-4 ${p.funding ? "xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]" : ""}`}>
      <section aria-label="Spending decision" className={`min-w-0 rounded-xl border p-5 sm:p-7 ${unknown ? "border-amber-300/40 bg-amber-300/[0.04]" : available < 0 ? "border-red-400/60 bg-red-400/[0.06]" : "border-emerald-400/50 bg-emerald-400/[0.05]"}`}>
        <h3 className={`text-sm font-semibold ${unknown ? "text-amber-200" : available < 0 ? "text-red-200" : "text-emerald-200"}`}>{unknown ? "Confirm cash before planning new spending" : available < 0 ? "More funding needed for existing plans" : "Available for new spending"}</h3>
        <p className={`mt-3 break-words text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl ${unknown ? "text-amber-200" : available < 0 ? "text-red-300" : "text-emerald-300"}`} role="status">{unknown ? "Not confirmed" : formatUsd(Math.abs(available))}</p>
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">{unknown ? "The historical funding limit does not establish available cash." : available < 0 ? "Unpaid bills and reserved plans exceed the money available. Add funding or revise plans before committing more." : "After unpaid bills and all reserved plans and game budgets."}</p>
        {!unknown && <>
          <dl className="mt-6 grid gap-4 border-t border-zinc-700/70 pt-5 text-sm sm:grid-cols-3" aria-label="How the cash is allocated">
            {[['Cash remaining',cash],['− Unpaid bills',owed],['− Reserved for plans',future]].map(([label,amount]) => <div key={String(label)}><dt className="text-zinc-400">{label}</dt><dd className="mt-1 text-lg font-medium tabular-nums text-zinc-100">{formatUsd(Number(amount))}</dd></div>)}
          </dl>
          <p className="mt-4 text-xs leading-relaxed text-zinc-500">Cash remaining is calculated from our records. Compare it with Bluevine when reconciling.</p>
          {state.billsOutsideBudget > 0 && <p className="mt-3 text-sm text-red-200">{formatUsd(state.billsOutsideBudget)} of unpaid bills is already unfunded.</p>}
        </>}
        {!p.preview && <nav aria-label="Manage budget records" className="mt-5 flex flex-wrap gap-x-5 gap-y-3 border-t border-zinc-700/70 pt-4 text-xs text-zinc-300">
          <Link className="underline underline-offset-4 hover:text-white" href="/admin/payments">Manage payments</Link>
          <Link className="underline underline-offset-4 hover:text-white" href="/admin/commitments">Manage work & bills</Link>
          <Link className="underline underline-offset-4 hover:text-white" href="/admin/overhead">Manage overhead & plans</Link>
          <Link className="underline underline-offset-4 hover:text-white" href="/admin/projects">Edit game budgets</Link>
          <Link className="underline underline-offset-4 hover:text-white" href="/admin/reconciliation">Reconcile bank balance</Link>
        </nav>}
      </section>
      {p.funding && <GmgFundingPanel funding={p.funding} variant="dashboard"/>}
    </div>

    {gap && <section aria-label="Unresolved historical funding difference" className="rounded-xl border border-amber-300/25 bg-amber-300/[0.03] px-5 py-4">
      <h3 className="text-sm font-semibold text-amber-200">Historical funding review · {formatUsd(Number(gap.difference))} difference from the old plan</h3>
      <p className="mt-2 text-sm leading-relaxed text-zinc-300">{gap.reviewSummary ?? "The old funding plan and the cash-based starting point count different things. Their difference is not confirmed additional debt from Coffee; historical funding still needs review."}</p>
      <details className="mt-3 text-xs text-zinc-400"><summary className="cursor-pointer underline underline-offset-4">See the difference</summary>
        {rows([["Previous agreed funding limit",Number(gap.previousBudget)],["− Coffee promise still expected at reset",Number(gap.unpaidPromiseAtBaseline)],["− Cash-reconciled starting total",Number(gap.fundedBaseline)],["= Unresolved difference",Number(gap.difference)]])}
        <p className="mt-4 whitespace-pre-wrap leading-relaxed">{gap.notes}</p>
      </details>
    </section>}

    <OpsShowDetails summary="Unpaid bills and reserved plans">
      <div className="grid gap-6 sm:grid-cols-2">
        <section><h4 className="text-sm font-medium text-white">Unpaid bills</h4>{rows(p.categories.map(c=>[c.label,c.approved]))}<p className="mt-4 border-t border-zinc-700 pt-3 text-sm font-medium text-white">Total owed: {formatUsd(owed)}</p></section>
        <section><h4 className="text-sm font-medium text-white">Already reserved</h4>{rows([["Planned costs",planned],["Unspent game budgets",p.remainingGameReservations]])}<p className="mt-4 border-t border-zinc-700 pt-3 text-sm font-medium text-white">Total reserved: {formatUsd(future)}</p><p className="mt-3 text-xs leading-relaxed text-zinc-400">Reserved money is still in the bank, but is already set aside. Removing a plan does not cancel an agreed unpaid bill.</p></section>
      </div>
    </OpsShowDetails>

    {p.overpaid > 0 && <OpsShowDetails tone="warning" summary={`${formatUsd(p.overpaid)} paid above agreed pay · Fix this`}>
      <div className="space-y-5">{(p.excessPayments ?? []).map(issue => <section key={issue.id} className="border-l-2 border-amber-300 pl-4">
        <h4 className="font-medium text-white">{issue.projectName} · {issue.person}</h4>
        <p className="mt-2 text-sm text-amber-200">Agreed {formatUsd(issue.agreed)} · Paid {formatUsd(issue.paid)} · Extra {formatUsd(issue.excess)}</p>
        <p className="mt-3 text-sm text-zinc-300">Bonus? Update agreed pay and add a note. Wrong payment entry? Correct the payment.</p>
        <div className="mt-3 flex flex-wrap gap-3">{p.preview ? <span className="text-xs text-zinc-400">Sample record · editing is available on real records</span> : <>
          <Link className="rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-zinc-950" href={`/admin/commitments?project=${encodeURIComponent(issue.projectId)}&edit=${encodeURIComponent(issue.id)}`}>Update agreed pay →</Link>
          <Link className="rounded-lg border border-zinc-600 px-3 py-2 text-sm text-white" href={`/admin/payments?project=${encodeURIComponent(issue.projectId)}`}>Review payments →</Link>
        </>}</div>
      </section>)}</div>
    </OpsShowDetails>}

    <OpsShowDetails summary="Accounting history and recorded expenses">
      {rows([[unknown ? "Historical funding limit (cash unconfirmed)" : "Cash-reconciled accounting total",cap],["− All recorded payments",paid],[unknown ? "= Historical limit less payments (cash unconfirmed)" : "= Cash remaining in records",cash]])}
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">The accounting total includes past spending. It is not money still available to spend{p.funding ? ", or a reconstruction of every historical deposit" : ""}. Unentered costs are excluded.</p>
      {p.funding?.notes && <details className="mt-4 text-xs text-zinc-400"><summary className="cursor-pointer">Reconciliation notes</summary><p className="mt-3 whitespace-pre-wrap leading-relaxed">{p.funding.notes}</p></details>}
      {!p.preview && <Link className="mt-4 inline-block text-xs text-zinc-300 underline underline-offset-4" href="/admin/settings">Update funding or the accounting baseline →</Link>}
      <div className="mt-6 overflow-x-auto"><table className="w-full text-left text-sm"><caption className="pb-3 text-left text-xs text-zinc-400">Recorded expenses, including overhead and inactive games</caption><thead className="border-b border-zinc-700 text-xs text-zinc-400"><tr><th className="py-3 font-normal">Expense</th><th className="text-right font-normal">Paid</th><th className="text-right font-normal">Unpaid</th></tr></thead><tbody className="divide-y divide-zinc-800">{[...p.categories,{label:"Total",paid,approved:owed}].map(c=><tr key={c.label} className="text-zinc-300"><th className="py-3 font-normal">{c.label}</th><td className="text-right tabular-nums">{formatUsd(c.paid)}</td><td className="text-right tabular-nums">{formatUsd(c.approved)}</td></tr>)}</tbody></table></div>
    </OpsShowDetails>
  </div>;
}

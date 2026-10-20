"use client";
import Link from "next/link";
import { studioOverviewTotals, studioBudgetState } from "@/lib/budget/studio-overview";
import { formatUsd } from "@/lib/format-money";
import { OpsShowDetails } from "./ops-ui/OpsShowDetails";
export type GmgKpiVisualProps = {
  remainingGameReservations: number;
  preview?: boolean;
  cap: number;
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
  categories: Array<{
    label: string;
    paid: number;
    approved: number;
    planned: number;
    total: number;
  }>;
};
const money = (value: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2,
}).format(value);

export function GmgKpiVisualBoard(p: GmgKpiVisualProps) {
  const fundingUnknown = p.fundingReceivedVerified === false;
  const {paid:allPaid, owed:allOwed, planned, used, future} = studioOverviewTotals(p.categories, p.remainingGameReservations);
  const over = used - p.cap;
  const state = studioBudgetState(allPaid, allOwed, future, p.cap);
  const hasRoom = used + future < p.cap;
  const cashRepresented = p.cap - allPaid;
  const freeAfterPlans = p.cap - used - future;
  const summaryClass = "cursor-pointer list-none rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white marker:hidden [&::-webkit-details-marker]:hidden";
  const rows = (items: Array<[string, number]>) => <dl className="mt-5 space-y-3 border-t border-zinc-700 pt-4 text-sm">{items.map(([label,value]) => {
    const warning = (/over budget/i.test(label) && value > 0) || (/total|paid \+ owed/i.test(label) && value > p.cap);
    const paid = label === "Paid" && value > 0;
    const emphasis = label.startsWith("=") || warning;
    const tone = warning ? "text-red-300" : paid ? "text-emerald-300" : emphasis ? "text-zinc-100" : "text-zinc-300";
    return <div key={label} className={`flex flex-wrap justify-between gap-x-3 gap-y-1 ${emphasis ? "border-t border-zinc-700 pt-3 font-medium" : ""}`}><dt className={tone}>{paid ? "✓ Paid" : label}</dt><dd className={`tabular-nums ${tone}`}>{money(value)}</dd></div>;
  })}</dl>;
  return <div className="space-y-5">
    {!fundingUnknown && <section className="rounded-xl border border-zinc-700 bg-zinc-950/30 p-5" aria-label="Bank balance check">
      <div className="flex flex-wrap items-baseline justify-between gap-3"><h3 className="text-sm font-semibold text-zinc-200">Bank balance check</h3><p className="text-3xl font-semibold tabular-nums text-white">{money(cashRepresented)}</p></div>
      <p className="mt-2 text-sm text-zinc-400">Funded budget − recorded spending. Compare this with the cash available to PartnerStudio in Bluevine.</p>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">{[["Unpaid bills",allOwed],["Unspent plans & game budgets",future],["Free after all plans",freeAfterPlans]].map(([label,value]) => <div key={String(label)}><dt className="text-zinc-400">{label}</dt><dd className={`mt-1 font-medium tabular-nums ${Number(value) < 0 ? "text-red-300" : "text-zinc-100"}`}>{money(Number(value))}</dd></div>)}</dl>
      <p className="mt-4 text-xs leading-relaxed text-zinc-400">These three amounts add up to the bank check above. Plans are still in the bank until paid. This is a records-based estimate; the bank statement confirms actual cash.</p>
    </section>}
    <section className={`rounded-xl border-t-4 p-5 sm:p-7 ${state.overallOver > 0 ? "border-red-400 bg-red-400/[0.09]" : "border-emerald-400 bg-emerald-400/[0.06]"}`} aria-label="Overall studio budget">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h3 className="text-sm font-semibold tracking-wider text-zinc-200">{fundingUnknown ? "HISTORICAL BUDGET · ALL PLANS INCLUDED" : "FUNDED BUDGET · ALL PLANS INCLUDED"}</h3>
        <span className={`text-sm font-semibold ${fundingUnknown ? "text-amber-200" : state.overallOver > 0 ? "text-red-300" : "text-emerald-300"}`}>{fundingUnknown ? "RECEIVED TOTAL UNVERIFIED" : state.overallOver > 0 ? "! WARNING" : "✓ ALL PLANS FIT"}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-2 tabular-nums">
        <span className={`text-4xl font-semibold tracking-tight sm:text-5xl ${state.overallOver > 0 ? "text-red-300" : "text-emerald-300"}`}>{money(used + future)}</span>
        <span className="text-2xl text-zinc-300">/ {money(p.cap)} {fundingUnknown ? "historical limit" : "funded"}</span>
      </div>
      <div className={`mt-4 space-y-2 text-lg font-semibold ${state.overallOver > 0 ? "text-red-300" : "text-emerald-300"}`} role="status">
        {state.overallOver > 0 ? <>
          <p>{future > 0 ? "Plans exceed the budget by" : "Already over budget by"} {money(state.overallOver)}.</p>
          {state.billsOutsideBudget > 0 && <p>That includes {money(state.billsOutsideBudget)} we already owe beyond our budget.</p>}
          {state.paidOver > 0 && <p>We already spent {money(state.paidOver)} over budget.</p>}
        </> : <p>{money(p.cap - used - future)} {fundingUnknown ? "under the historical limit." : "left after all plans."}</p>}
      </div>
      <p className="mt-3 text-sm text-zinc-400">{fundingUnknown ? "This limit includes past promises. It does not establish available funds." : "The funded total includes past spending. The remainder is a budget calculation; compare the bank check above with Bluevine."}</p>
      <details className="group mt-4">
        <summary className={`${summaryClass} text-xs text-zinc-300 underline underline-offset-4`}>Show what’s included ＋</summary>
        {rows([["Paid",allPaid],["+ Still owe",allOwed],["+ Planned costs",planned],["+ Unspent game budgets",p.remainingGameReservations],["= Overall total",used+future]])}
        <p className="mt-4 text-sm text-zinc-300">Removing plans does not reduce payments owed.</p>
      </details>
    </section>
    <div className="grid items-stretch gap-3 lg:grid-cols-2">
      <details className={`group rounded-xl border-t-4 border p-5 transition-colors sm:p-7 ${over > 0 ? "border-red-400/50 border-t-red-400 bg-red-400/[0.09] hover:bg-red-400/[0.13]" : "border-zinc-700 border-t-zinc-600 bg-zinc-950/20 hover:bg-zinc-800/40"}`}>
        <summary className={`${summaryClass} flex flex-col lg:min-h-[250px]`}>
          <span className={`block text-sm font-semibold tracking-wider ${over > 0 ? "text-red-300" : used + future > p.cap ? "text-red-300" : hasRoom ? "text-emerald-300" : "text-zinc-300"}`}>{over > 0 ? "! OVER BUDGET INCLUDING UNPAID BILLS" : used + future > p.cap ? "! PLANS EXCEED BUDGET" : "STUDIO BUDGET"}</span>
          <span className="mt-5 flex flex-wrap items-end gap-x-5 gap-y-3">
            <span><span className={`block text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl ${used > p.cap ? "text-red-300" : hasRoom ? "text-emerald-300" : "text-zinc-200"}`}>{money(used)}</span><span className="mt-2 block text-sm text-zinc-300">Spent + still owe</span></span>
            <span className="self-center text-2xl text-zinc-500" aria-hidden="true">/</span>
            <span><span className="block text-3xl font-semibold tracking-tight tabular-nums text-zinc-200 sm:text-4xl">{money(p.cap)}</span><span className="mt-2 block text-sm text-zinc-300">{fundingUnknown ? "Historical limit" : "Funded budget"}</span></span>
          </span>
          <span className={`mt-5 block text-2xl font-semibold tabular-nums ${over > 0 ? "text-red-300" : hasRoom ? "text-emerald-300" : "text-zinc-200"}`}>{over > 0 ? allPaid <= p.cap ? `${money(over)} owed beyond our budget` : `${money(over)} over budget in total` : `${money(-over)} ${fundingUnknown ? "under the historical limit before plans" : "left before new plans"}`}</span>
          <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5 text-xs text-zinc-400"><span>Development + marketing + overhead</span><span className="text-zinc-200 underline underline-offset-4 group-open:hidden">Show calculation ＋</span><span className="hidden text-zinc-200 underline underline-offset-4 group-open:inline">Close −</span></span>
        </summary>
        {rows([["Paid",allPaid],["+ Owed",allOwed],["= Total",used],["− Budget",p.cap],[over > 0 ? "= Over budget" : "= Budget left",Math.abs(over)]])}
      </details>
      <details className={`group rounded-xl border border-t-4 p-5 transition-colors sm:p-7 ${allOwed > 0 && over > 0 ? "border-red-400/30 border-t-red-400 bg-red-400/[0.04] hover:bg-red-400/[0.08]" : "border-zinc-700/60 border-t-zinc-600 bg-zinc-950/20 hover:bg-zinc-800/40"}`}>
        <summary className={`${summaryClass} flex flex-col lg:min-h-[250px]`}>
          <span className={`block text-sm font-semibold tracking-wider ${allOwed > 0 && over > 0 ? "text-red-200" : "text-zinc-300"}`}>{allOwed > 0 ? "WE STILL OWE" : "NOTHING LEFT TO PAY"}</span>
          <span className={`mt-5 block text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl ${allOwed > 0 && over > 0 ? "text-red-200" : allOwed === 0 ? "text-emerald-300" : "text-zinc-100"}`}>{money(allOwed)}</span>
          <span className="mt-5 block text-lg text-zinc-300"><span className="text-emerald-300">{money(allPaid)} already paid</span></span>
          <span className="mt-auto flex flex-wrap justify-between gap-2 pt-5 text-xs text-zinc-400"><span>All PartnerStudio expenses</span><span className="text-zinc-200 underline underline-offset-4 group-open:hidden">View payments ＋</span><span className="hidden text-zinc-200 underline underline-offset-4 group-open:inline">Close −</span></span>
        </summary>
        {rows(p.categories.map(c=>[c.label,c.approved]))}
      </details>
    </div>
    {p.overpaid > 0 && <OpsShowDetails tone="warning" summary={`${money(p.overpaid)} paid above agreed pay · Fix this`}>
      <div className="space-y-5">{(p.excessPayments ?? []).map(issue => <section key={issue.id} className="border-l-2 border-amber-300 pl-4">
        <h4 className="font-medium text-white">{issue.projectName} · {issue.person}</h4>
        <p className="mt-2 text-sm text-amber-200">Agreed {money(issue.agreed)} · Paid {money(issue.paid)} · Extra {money(issue.excess)}</p>
        <p className="mt-3 text-sm text-zinc-300">Bonus? Update agreed pay and add a note. Wrong payment entry? Correct the payment.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          {p.preview ? <span className="text-xs text-zinc-400">Sample record · editing is available on real records</span> : <>
            <Link className="rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-200" href={`/admin/commitments?project=${encodeURIComponent(issue.projectId)}&edit=${encodeURIComponent(issue.id)}`}>Update agreed pay →</Link>
            <Link className="rounded-lg border border-zinc-600 px-3 py-2 text-sm text-white hover:border-zinc-300" href={`/admin/payments?project=${encodeURIComponent(issue.projectId)}`}>Review payments →</Link>
          </>}
        </div>
      </section>)}</div>
      <p className="mt-4 text-xs text-zinc-400">Changing the project budget won’t fix this. If the extra payment really happened by mistake, keep the record until it’s resolved.</p>
    </OpsShowDetails>}
    <OpsShowDetails summary="All expenses">
      <dl className="divide-y divide-zinc-800 sm:hidden">{[...p.categories,{label:"Total",paid:allPaid,approved:allOwed}].map(c => <div key={c.label} className="py-3"><dt className="flex flex-wrap justify-between gap-2 text-sm text-white"><span>{c.label}</span><span className={`tabular-nums ${c.label === "Total" && used > p.cap ? "text-red-300" : ""}`}>{money(c.paid+c.approved)}</span></dt><dd className="mt-1 text-xs"><span className={c.paid > 0 ? "text-emerald-300" : "text-zinc-400"}>{c.paid > 0 ? "✓ Paid" : "Paid"} {money(c.paid)}</span><span className="text-zinc-400"> · Owed {money(c.approved)}</span></dd></div>)}</dl>
      <table className="hidden w-full text-left text-sm sm:table"><caption className="pb-3 text-left text-xs text-zinc-400">PartnerStudio · Includes overhead and inactive games</caption><thead className="border-b border-zinc-700 text-xs text-zinc-400"><tr><th className="py-3 font-normal">Expense</th><th className="text-right font-normal">Paid</th><th className="text-right font-normal">Owed</th><th className="text-right font-normal">Total</th></tr></thead><tbody className="divide-y divide-zinc-800">{[...p.categories,{label:"Total",paid:allPaid,approved:allOwed}].map(c=><tr key={c.label} className={c.label==="Total"?"font-semibold text-white":"text-zinc-300"}><th className="py-4 font-normal">{c.label}</th>{[c.paid,c.approved,c.paid+c.approved].map((n,i)=><td key={i} className={`text-right tabular-nums ${c.label === "Total" && i === 2 && n > p.cap ? "text-red-300" : i === 0 && n > 0 ? "text-emerald-300" : ""}`}>{formatUsd(n)}</td>)}</tr>)}</tbody></table>
    </OpsShowDetails>
    <details className="text-xs text-zinc-400"><summary className="cursor-pointer py-2 font-medium text-amber-300 underline underline-offset-4">About these totals</summary><p className="max-w-xl py-3 leading-relaxed">Unentered expenses are excluded. {fundingUnknown ? "Historical funding received is unverified. " : "Unpaid funding promises are excluded from the budget. "}For verified cash, see bank reconciliation. All PartnerStudio expense categories count toward this studio total; marketing groups records labelled “Ads”.</p></details>
  </div>;
}

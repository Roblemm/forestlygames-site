"use client";
import { AdminShellFrame } from "@/components/admin/AdminShellFrame";
import { AdminNavLink } from "@/components/admin/AdminNavLink";
import { FinancePageHeader } from "@/components/admin/FinancePageHeader";
import { OverviewDueSoonView, OverviewAgreementsView, OverviewBudgetPressureView, OverviewGmgGridView } from "@/components/admin/OverviewDetailViews";
import { NAV_ITEMS } from "@/lib/ops/ui-copy";
import { useState } from "react";
import { GmgKpiVisualBoard, type GmgKpiVisualProps } from "@/components/admin/GmgKpiVisualBoard";

const sample: GmgKpiVisualProps = {
  preview:true, cap:5000, paidAllSourcesSoFar:4245, approvedUnpaid:1565,
  plannedUnpaid:50, remainingGameReservations:0, overpaid:0,
  coffeePaidSoFar:3180, coffeePaidSourceConfigured:true, budgetedGamesUsd:5130,
  unallocatedToGames:-130, leftAfterCoffeePayouts:1820, leftAfterProjectBudgets:-130,
  leftAfterDetailedCommitments:-860,
  categories:[{label:"Game work",paid:3495,approved:1565,planned:50,total:5110},
    {label:"Marketing",paid:750,approved:0,planned:0,total:750},
    {label:"Overhead",paid:225,approved:0,planned:0,total:225}],
};
export function FinancePreview() {
  const [scenario,setScenario]=useState("current");
  const data={...sample,cap:scenario==="zero"?0:scenario==="funded"?8000:scenario==="plans"?7000:5000,
    remainingGameReservations:(scenario==="reserved" || scenario==="plans")?2000:0,
    excessPayments:scenario==="excess"?[{id:"sample",projectId:"sample",projectName:"Sample game",person:"Builder",agreed:50,paid:105,excess:55}]:[],
    overpaid:scenario==="excess"?55:0};
  return <AdminShellFrame navigation={NAV_ITEMS.map(item=><AdminNavLink key={item.href} href={item.href} emoji={item.emoji} activeOverride={item.href === "/admin"}>{item.label}</AdminNavLink>)} account={<span className="text-xs text-zinc-400">Sample preview · no account</span>}>
    <div className="space-y-8 pb-16">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-700 pb-5">
      <div><p className="text-sm text-zinc-300">Local design preview · sample data</p><p className="mt-1 text-xs text-zinc-400">No login, database access, or Discord connection.</p></div>
      <label className="text-sm text-zinc-300">Scenario <select aria-label="Scenario" value={scenario} onChange={e=>setScenario(e.target.value)} className="ml-2 rounded-lg border border-zinc-600 bg-zinc-900 p-2 text-white"><option value="current">Over budget</option><option value="reserved">Keep $2,000 reserved</option><option value="plans">Only plans exceed budget</option><option value="zero">Budget set to zero</option><option value="funded">Budget increased to $8,000</option><option value="excess">Excess payment flagged</option></select></label>
    </div>
    <FinancePageHeader owed={2115} overdue={0} reviews={1} />
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 sm:p-6"><h2 className="mb-6 text-lg font-semibold text-white">Moonlit Studio</h2><GmgKpiVisualBoard {...data}/></section>
    <OverviewDueSoonView dueSoon={[{id:"sample",projectId:"sample",projectName:"Sample game",personLabel:"Builder",amountRemaining:320,dueDate:null,publicCode:"SAMPLE",agreementNeedsReview:false}]} />
    <OverviewAgreementsView needsReview={[{id:"sample",projectId:"sample",projectName:"Sample game",personLabel:"Builder"}]} />
    <OverviewBudgetPressureView pressure={[{id:"sample",name:"Sample game",status:"Active",targetDeadline:null,budget:500,robuxBudgetNative:0,paid:180,detailedUsedReserved:320,remaining:0,studioSlug:"gmg",studioName:"Moonlit Studio"}]} overheadPressure={[{id:"sample-overhead",name:"Sample overhead",status:"Active",targetDeadline:null,budget:225,robuxBudgetNative:0,paid:225,detailedUsedReserved:0,remaining:0,studioSlug:"gmg",studioName:"Moonlit Studio"}]} />
    <OverviewGmgGridView gmgGrid={[{id:"sample",studioSlug:"gmg",projectName:"Sample game",status:"Active",budget:500,paid:180,detailed:320,capReserve:0,budgetRule:"normal"}]} />
    </div>
  </AdminShellFrame>;
}

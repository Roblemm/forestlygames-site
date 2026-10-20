"use client";
import type {FlowBreakdown} from "@/lib/budget/flow-breakdown";
import Link from "next/link";
import {FinanceCashAllocation} from "./FinanceCashAllocation";
import type {ReactNode} from "react";
import {studioOverviewTotals,studioBudgetState} from "@/lib/budget/studio-overview";
import {cents} from "@/lib/budget/money";
import type {GmgFunding} from "@/lib/budget/funding";
import {formatUsd} from "@/lib/format-money";
import {GmgFundingPanel} from "./GmgFundingPanel";
import {FinanceHistory} from "./FinanceHistory";
import {FinanceIcon} from "./FinanceIcon";

export type GmgKpiVisualProps={
 scheduledOverhead?:number;flowBreakdown?:FlowBreakdown;remainingGameReservations:number;preview?:boolean;cap:number;funding?:GmgFunding;fundingReceivedVerified?:boolean;coffeePaidSoFar:number;budgetedGamesUsd:number;unallocatedToGames:number;leftAfterCoffeePayouts:number;leftAfterProjectBudgets:number;leftAfterDetailedCommitments:number;paidAllSourcesSoFar:number;coffeePaidSourceConfigured:boolean;approvedUnpaid:number;plannedUnpaid:number;overpaid:number;
 excessPayments?:Array<{id:string;projectId:string;projectName:string;person:string;agreed:number;paid:number;excess:number}>;
 categories:Array<{label:string;paid:number;approved:number;planned:number;total:number}>;
 bankStatementDate?:string|null;hideDetails?:boolean;
};
function totals(p:GmgKpiVisualProps){
 const unknown=p.fundingReceivedVerified===false||p.funding?.fundingReceivedTotal===null,cap=p.funding?.fundingReceivedTotal==null?p.cap:Number(p.funding.fundingReceivedTotal),base=studioOverviewTotals(p.categories,p.remainingGameReservations),s={...base,owed:(cents(base.owed)+cents(p.scheduledOverhead??0))/100},cash=(cents(cap)-cents(s.paid))/100,available=(cents(cash)-cents(s.owed)-cents(s.future))/100;
 return {...s,unknown,cap,cash,available,state:studioBudgetState(s.paid,s.owed,s.future,cap)};
}
export function GmgKpiVisualBoard(p:GmgKpiVisualProps){
 const {unknown,cap,paid,cash,owed,future,available}=totals(p);
 return <><div className="finance-money-layout"><FinanceCashAllocation cash={cash} owed={owed} reserved={future} available={available} unknown={unknown} bankStatementDate={p.bankStatementDate} breakdown={p.flowBreakdown} fallbackCategories={p.categories} remainingReservations={p.remainingGameReservations} scheduledOverhead={p.scheduledOverhead} funded={unknown?undefined:cap} paidTotal={paid}/>{p.funding&&<div className="finance-coffee-card"><GmgFundingPanel funding={p.funding} variant="dashboard" preview={p.preview}/></div>}</div>
 {p.overpaid>0&&<details className="finance-disclosure finance-overpayment-review"><summary><FinanceIcon name="alert"/><strong>Payment review needed</strong><FinanceIcon name="chevron"/></summary><div className="finance-disclosure-body"><h3>{formatUsd(p.overpaid)} paid above agreed pay</h3>{p.excessPayments?.map(issue=><p key={issue.id}>{issue.projectName} · {issue.person}: agreed {formatUsd(issue.agreed)}, paid {formatUsd(issue.paid)}. <Link className="finance-text-link" href={`/admin/commitments?project=${encodeURIComponent(issue.projectId)}&edit=${encodeURIComponent(issue.id)}`}>Review agreed pay</Link></p>)}</div></details>}
 {!p.hideDetails&&<GmgBudgetDetails {...p}/>}</>;
}
export function GmgBudgetFooter(p:GmgKpiVisualProps){
 const {paid,owed,future}=totals(p),used=(cents(paid)+cents(owed)+cents(future))/100;
 return p.funding?<GmgFundingPanel funding={p.funding} variant="budget-footer" budgetUsed={used} preview={p.preview}/>:null;
}
function CategoryBars({items,total,tone}:{items:Array<[string,number]>;total:number;tone:"bills"|"plans"}){
 return <dl className={`finance-category-bars tone-${tone}`}>{items.map(([label,amount])=>{const percent=total>0?amount/total*100:0,icon=/game|work/i.test(label)?"🎮":/overhead/i.test(label)?"🧰":/marketing/i.test(label)?"📣":"📌";return <div key={label} title={formatUsd(amount)+" · "+percent.toFixed(1)+"% of "+tone}><dt>{icon} {label}</dt><dd>{formatUsd(amount)}<small>{percent.toFixed(0)}%</small></dd><div className="finance-category-track" aria-hidden="true"><span style={{width:Math.max(0,Math.min(100,percent))+"%"}}/></div></div>;})}</dl>;
}
export function GmgBudgetDetails(p:GmgKpiVisualProps&{children?:ReactNode}){
 const {unknown,cap,paid,cash,owed,planned,future}=totals(p);
 return <div className="finance-details-stack"><details className="finance-disclosure" id="budget-details"><summary><FinanceIcon name="chart"/><span><strong>Budgets & plans</strong></span><FinanceIcon name="chevron"/></summary><div className="finance-disclosure-body"><div className="finance-detail-columns"><section><h3>💸 {p.scheduledOverhead?"Bills & upcoming":"Unpaid bills"}</h3><CategoryBars items={[...p.categories.map(c=>[c.label,c.approved] as [string,number]),...(p.scheduledOverhead?[["Scheduled · not approved",p.scheduledOverhead] as [string,number]]:[])]} total={owed} tone="bills"/><p>{p.scheduledOverhead?"Total held":"Total owed"}: <strong>{formatUsd(owed)}</strong></p></section><section><h3>🔒 Already reserved</h3><CategoryBars items={[["Planned costs",planned],["Unspent game budgets",p.remainingGameReservations]]} total={future} tone="plans"/><p>Total reserved: <strong>{formatUsd(future)}</strong></p></section></div><p className="finance-muted">Reserved money is still in the bank, but already set aside. Removing a plan does not cancel an agreed unpaid bill.</p><nav aria-label="Manage budget records" className="finance-detail-links"><Link href="/admin/commitments">Manage work & bills</Link><Link href="/admin/overhead">Manage overhead & plans</Link><Link href="/admin/projects">Edit game budgets</Link></nav><div className="finance-budget-tables">{p.children}</div></div></details>
 <FinanceHistory funding={p.funding} cap={cap} paid={paid} cash={cash} unknown={unknown} categories={p.categories} breakdown={p.flowBreakdown}/></div>;
}

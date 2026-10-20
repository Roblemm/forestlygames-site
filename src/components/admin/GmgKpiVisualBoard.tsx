"use client";
import Link from "next/link";
import {FinanceTruboo} from "./FinanceTruboo";
import {FinanceCashAllocation} from "./FinanceCashAllocation";
import {cashHealth} from "@/lib/budget/cash-health";
import type {ReactNode} from "react";
import {studioOverviewTotals,studioBudgetState} from "@/lib/budget/studio-overview";
import {cents} from "@/lib/budget/money";
import type {GmgFunding} from "@/lib/budget/funding";
import {formatUsd} from "@/lib/format-money";
import {formatAdminDate} from "@/lib/format-admin";
import {GmgFundingPanel} from "./GmgFundingPanel";
import {FinanceIcon} from "./FinanceIcon";

export type GmgKpiVisualProps={
 remainingGameReservations:number;preview?:boolean;cap:number;funding?:GmgFunding;fundingReceivedVerified?:boolean;coffeePaidSoFar:number;budgetedGamesUsd:number;unallocatedToGames:number;leftAfterCoffeePayouts:number;leftAfterProjectBudgets:number;leftAfterDetailedCommitments:number;paidAllSourcesSoFar:number;coffeePaidSourceConfigured:boolean;approvedUnpaid:number;plannedUnpaid:number;overpaid:number;
 excessPayments?:Array<{id:string;projectId:string;projectName:string;person:string;agreed:number;paid:number;excess:number}>;
 categories:Array<{label:string;paid:number;approved:number;planned:number;total:number}>;
 bankStatementDate?:string|null;hideDetails?:boolean;
};
function totals(p:GmgKpiVisualProps){
 const unknown=p.fundingReceivedVerified===false||p.funding?.fundingReceivedTotal===null,cap=p.funding?.fundingReceivedTotal==null?p.cap:Number(p.funding.fundingReceivedTotal),s=studioOverviewTotals(p.categories,p.remainingGameReservations),cash=(cents(cap)-cents(s.paid))/100,available=(cents(cash)-cents(s.owed)-cents(s.future))/100;
 return {...s,unknown,cap,cash,available,state:studioBudgetState(s.paid,s.owed,s.future,cap)};
}
function MoneyRows({items}:{items:Array<[string,number]>}){return <dl className="finance-money-rows">{items.map(([label,amount])=><div key={label}><dt>{label}</dt><dd>{formatUsd(amount)}</dd></div>)}</dl>;}
export function GmgKpiVisualBoard(p:GmgKpiVisualProps){
 const {unknown,cap,cash,paid,owed,future,available,state}=totals(p),health=cashHealth(cash,available,unknown),used=(cents(paid)+cents(owed)+cents(future))/100,usedPercent=cap>0?used/cap*100:0;
 return <><div className="finance-budget-grid" data-cash-health={health.level}><div className="finance-budget-summary">{p.funding&&<GmgFundingPanel funding={p.funding} variant="budget-summary" budgetUsed={used} preview={p.preview}/>}</div>
 <section className={`finance-spending health-${health.level} ${unknown?"is-unconfirmed":available<0?"is-shortfall":""}`} aria-label="Spending decision">
  <div className="finance-condition"><strong>{health.icon} {health.label}</strong><span>{unknown?"Confirm the starting balance":available<0?"Existing commitments are not fully funded":health.level==="tight"?"Review cash before adding commitments":"Existing bills and plans are covered in the records"}</span></div>
  <div className="finance-spending-title"><h3>{unknown?"Confirm cash before planning new spending":available<0?"More funding needed for existing plans":"Available for new spending"}</h3></div><p className="finance-available" role="status">{unknown?"Not confirmed":formatUsd(Math.abs(available))}</p><p>{unknown?"Confirm the funded budget to establish a starting balance.":available<0?"Unpaid bills and reserved plans exceed the available cash.":"After unpaid bills and reserved plans."}</p>
  {!unknown&&<p className="finance-free-share">{health.freePercent!.toFixed(1)}% of recorded cash is free after commitments.</p>}
  {state.billsOutsideBudget>0&&<p className="finance-form-error">{formatUsd(state.billsOutsideBudget)} of unpaid bills is already unfunded.</p>}
  {!unknown&&cap>0&&<div className="finance-used-visual"><div><strong>{usedPercent.toFixed(1)}% allocated</strong><span>of received funding</span></div><div className="finance-used-track" role="progressbar" aria-label="Received funding paid, owed or reserved" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(Math.max(usedPercent,0),100)} aria-valuetext={usedPercent.toFixed(1)+"% used or reserved"}><span style={{width:Math.min(Math.max(usedPercent,0),100)+"%"}}/></div><small>Paid + unpaid bills + reserved plans. Coffee’s unpaid promise is excluded.</small></div>}
  <span className="finance-badge">🏦 Based on records · bank check needed</span>
  {health.level!=="healthy"?<Link className="finance-button finance-button-secondary finance-cash-action" href="/admin/reconciliation">🏦 Check cash & bank records</Link>:<FinanceTruboo/>}
  <details className="finance-health-rule"><summary>How is this status decided?</summary><p>A low buffer means 10% or less of recorded cash remains after unpaid bills and plans. This flags attention; it does not pause spending or verify the bank.</p></details>
 </section>
 <FinanceCashAllocation cash={cash} owed={owed} reserved={future} available={available} unknown={unknown}/>
 {p.funding&&<div className="finance-coffee-card"><GmgFundingPanel funding={p.funding} variant="dashboard" preview={p.preview}/></div>}
 <section className="finance-bank-check" aria-label="Bank reconciliation status"><FinanceIcon name="alert"/><div><h3>Bank check: <strong>Manual review required</strong></h3><p>{p.bankStatementDate?`Latest recorded Bluevine balance snapshot: ${formatAdminDate(p.bankStatementDate)}.`:"Latest Bluevine check: unknown."} Current bank balance is not connected.</p></div><Link className="finance-button finance-button-secondary" href="/admin/reconciliation">Check bank balance</Link></section>
 </div>
 {p.overpaid>0&&<section className="finance-bank-check"><FinanceIcon name="alert"/><div><h3>{formatUsd(p.overpaid)} paid above agreed pay</h3>{p.excessPayments?.map(issue=><p key={issue.id}>{issue.projectName} · {issue.person}: agreed {formatUsd(issue.agreed)}, paid {formatUsd(issue.paid)}. <Link className="finance-text-link" href={`/admin/commitments?project=${encodeURIComponent(issue.projectId)}&edit=${encodeURIComponent(issue.id)}`}>Review agreed pay</Link></p>)}</div></section>}
 {!p.hideDetails&&<GmgBudgetDetails {...p}/>}</>;
}
function CategoryBars({items,total,tone}:{items:Array<[string,number]>;total:number;tone:"bills"|"plans"}){
 return <dl className={`finance-category-bars tone-${tone}`}>{items.map(([label,amount])=>{const percent=total>0?amount/total*100:0,icon=/game|work/i.test(label)?"🎮":/overhead/i.test(label)?"🧰":/marketing/i.test(label)?"📣":"📌";return <div key={label} title={formatUsd(amount)+" · "+percent.toFixed(1)+"% of "+tone}><dt>{icon} {label}</dt><dd>{formatUsd(amount)}<small>{percent.toFixed(0)}%</small></dd><div className="finance-category-track" aria-hidden="true"><span style={{width:Math.max(0,Math.min(100,percent))+"%"}}/></div></div>;})}</dl>;
}
export function GmgBudgetDetails(p:GmgKpiVisualProps&{children?:ReactNode}){
 const {unknown,cap,paid,cash,owed,planned,future}=totals(p),gap=p.funding?.reconciliation;
 return <div className="finance-details-stack"><details className="finance-disclosure" id="budget-details"><summary><FinanceIcon name="chart"/><span><strong>Budgets and reservations</strong></span><FinanceIcon name="chevron"/></summary><div className="finance-disclosure-body"><div className="finance-detail-columns"><section><h3>💸 Unpaid bills</h3><CategoryBars items={p.categories.map(c=>[c.label,c.approved])} total={owed} tone="bills"/><p>Total owed: <strong>{formatUsd(owed)}</strong></p></section><section><h3>🔒 Already reserved</h3><CategoryBars items={[["Planned costs",planned],["Unspent game budgets",p.remainingGameReservations]]} total={future} tone="plans"/><p>Total reserved: <strong>{formatUsd(future)}</strong></p></section></div><p className="finance-muted">Reserved money is still in the bank, but already set aside. Removing a plan does not cancel an agreed unpaid bill.</p><nav aria-label="Manage budget records" className="finance-detail-links"><Link href="/admin/commitments">Manage work & bills</Link><Link href="/admin/overhead">Manage overhead & plans</Link><Link href="/admin/projects">Edit game budgets</Link></nav><div className="finance-budget-tables">{p.children}</div></div></details>
 <details className="finance-disclosure"><summary><FinanceIcon name="agreements"/><span><span className="finance-history-heading"><strong>Accounting history and recorded expenses</strong>{gap&&<span className="finance-badge finance-badge-warning">Historical review unresolved</span>}</span>{gap&&<small>Historical difference: {formatUsd(Number(gap.difference))} · Details in accounting history</small>}</span><FinanceIcon name="chevron"/></summary><div className="finance-disclosure-body"><MoneyRows items={[[unknown?"Historical funding limit (cash unconfirmed)":"Cash-reconciled accounting total",cap],["− All recorded payments",paid],[unknown?"Historical limit less payments (cash unconfirmed)":"Cash remaining in records",cash]]}/><p className="finance-muted">The accounting total includes past spending. Unentered costs are excluded.</p>{gap&&<section aria-label="Unresolved historical funding difference" className="finance-historical-note"><h3>Historical funding review · {formatUsd(Number(gap.difference))} difference from the old plan</h3><p>{gap.reviewSummary??"This historical difference is not confirmed additional debt from Coffee."}</p><MoneyRows items={[["Previous agreed funding limit",Number(gap.previousBudget)],["− Coffee promise expected at reset",Number(gap.unpaidPromiseAtBaseline)],["− Cash-reconciled starting total",Number(gap.fundedBaseline)],["Historical difference",Number(gap.difference)]]}/><p className="finance-preserve-lines">{gap.notes}</p></section>}{p.funding?.notes&&<details><summary>Reconciliation notes</summary><p className="finance-preserve-lines">{p.funding.notes}</p></details>}<div className="finance-table-scroll"><table className="finance-table"><caption>Recorded expenses, including overhead and inactive games</caption><thead><tr><th scope="col">Expense</th><th scope="col">Paid</th><th scope="col">Unpaid</th></tr></thead><tbody>{[...p.categories,{label:"Total",paid,approved:owed}].map(c=><tr key={c.label}><th scope="row">{c.label}</th><td>{formatUsd(c.paid)}</td><td>{formatUsd(c.approved)}</td></tr>)}</tbody></table></div><div className="finance-detail-links"><Link href="/admin/payments">Manage payments</Link><Link href="/admin/reconciliation">Reconcile bank balance</Link><Link href="/admin/settings">Funding settings</Link></div></div></details></div>;
}

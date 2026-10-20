import {cents} from './money';
import type {FlowBreakdown,FlowBreakdownRow} from './flow-breakdown';
export type BudgetDestination={id:string;projectId?:string;name:string;paid:number;bills:number;reserved:number;scheduled:number;amount:number;rows:FlowBreakdownRow[]};
/** A partition of the same ledger used by the cash flow, including inactive projects. */
export function wholeBudget(funded:number,breakdown:FlowBreakdown){
 const grouped=new Map<string,BudgetDestination>();
 for(const row of [...breakdown.paid??[],...breakdown.bills,...breakdown.reserved]){
  if(cents(row.amount)<=0)continue;
  const id=row.attributedProjectId??row.projectId??row.project??'unassigned',existing=grouped.get(id)??{id,projectId:row.attributedProjectId??row.projectId,name:row.attributedProject||(row.project==='Advertising'?'Advertising · unassigned':row.project)||'Other recorded costs',paid:0,bills:0,reserved:0,scheduled:0,amount:0,rows:[]};
  const key=row.kind==='paid'?'paid':row.kind==='forecast'?'scheduled':row.kind==='bill'?'bills':'reserved';
  existing[key]+=cents(row.amount);existing.amount+=cents(row.amount);existing.rows.push(row);grouped.set(id,existing);
 }
 const groups=[...grouped.values()].sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name)).map(g=>({...g,paid:g.paid/100,bills:g.bills/100,reserved:g.reserved/100,scheduled:g.scheduled/100,amount:g.amount/100}));
 const allocated=groups.reduce((sum,g)=>sum+cents(g.amount),0),left=cents(funded)-allocated;
 return {groups,funded:cents(funded)/100,allocated:allocated/100,left:Math.max(0,left)/100,shortfall:Math.max(0,-left)/100};
}

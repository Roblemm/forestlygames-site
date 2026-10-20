import {cents,lineBalance} from './money';
import type {FinancialLine} from './financial-lines';
import {parseCommitmentPersonSlot} from '@/lib/commitment-person-slot';
export type FlowBreakdownRow={id:string;label:string;project:string;amount:number;kind:'bill'|'plan'|'allocation';dueDate?:string|null};
export type FlowBreakdown={bills:FlowBreakdownRow[];reserved:FlowBreakdownRow[]};
export type FlowAllocation={id:string;name:string;budget:number;paid:number;approved:number;planned:number};
/** Same USD ledger and per-project reservation rules as the overview totals. */
export function buildFlowBreakdown(lines:FinancialLine[],allocations:FlowAllocation[]):FlowBreakdown{
 const bills:FlowBreakdownRow[]=[],reserved:FlowBreakdownRow[]=[];
 for(const line of lines){
  const b=lineBalance(line.amount,line.paid,line.status),base={id:line.id,label:parseCommitmentPersonSlot(line.label).displayPrimary,project:line.project_name,dueDate:line.due_date};
  if(b.approved>0)bills.push({...base,kind:'bill',amount:b.approved/100});
  if(b.planned>0)reserved.push({...base,kind:'plan',amount:b.planned/100});
 }
 for(const p of allocations){const amount=Math.max(0,cents(p.budget)-cents(p.paid)-cents(p.approved)-cents(p.planned))/100;if(amount>0)reserved.push({id:'allocation-'+p.id,label:'Unspent game budget',project:p.name,kind:'allocation',amount});}
 return {bills,reserved};
}

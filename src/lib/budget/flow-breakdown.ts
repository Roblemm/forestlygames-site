import {cents,lineBalance} from './money';
import type {FinancialLine} from './financial-lines';
import type {AdvertisingGameCost} from './advertising';
import {parseCommitmentPersonSlot} from '@/lib/commitment-person-slot';
export type FlowBreakdownRow={id:string;label:string;project:string;amount:number;kind:'bill'|'plan'|'allocation'|'paid'|'forecast'|'reported-ad';costType?:'advertising';dueDate?:string|null;projectId?:string;attributedProjectId?:string;attributedProject?:string;agreed?:number;paid?:number;pending?:number;status?:string;notes?:string|null;publicCode?:string|null;scheduleId?:string};
export type FlowBreakdown={bills:FlowBreakdownRow[];reserved:FlowBreakdownRow[];paid?:FlowBreakdownRow[];reportedAds?:AdvertisingGameCost[]};
export type FlowAllocation={id:string;name:string;budget:number;paid:number;approved:number;planned:number};
/** Same USD ledger and per-project reservation rules as the overview totals. */
export function buildFlowBreakdown(lines:FinancialLine[],allocations:FlowAllocation[]):FlowBreakdown{
 const bills:FlowBreakdownRow[]=[],reserved:FlowBreakdownRow[]=[],paid:FlowBreakdownRow[]=[];
 for(const line of lines){
  const b=lineBalance(line.amount,line.paid,line.status),base={id:line.id,label:parseCommitmentPersonSlot(line.label).displayPrimary,project:line.project_name,dueDate:line.due_date,projectId:line.project_id,agreed:cents(line.amount)/100,paid:cents(line.paid)/100,pending:cents(line.pending)/100,status:line.status,notes:line.notes,publicCode:line.public_code};
  if(cents(line.paid)>0)paid.push({...base,kind:"paid",amount:cents(line.paid)/100});
  if(b.approved>0)bills.push({...base,kind:'bill',amount:b.approved/100});
  if(b.planned>0)reserved.push({...base,kind:'plan',amount:b.planned/100});
 }
 for(const p of allocations){const amount=Math.max(0,cents(p.budget)-cents(p.paid)-cents(p.approved)-cents(p.planned))/100;if(amount>0)reserved.push({id:'allocation-'+p.id,label:'Unspent game budget',project:p.name,kind:'allocation',projectId:p.id,agreed:p.budget,paid:p.paid,amount});}
 return {bills,reserved,paid};
}

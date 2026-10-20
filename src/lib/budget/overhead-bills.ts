import {forecastOverhead,type OverheadDashboardData} from './overhead';
import {amountToUsd,DEFAULT_ROBUX_TO_USD} from './currency';
import {cents} from './money';
import type {FlowBreakdownRow} from './flow-breakdown';

/** A cash planning allowance, never approval of a new payable. Past unpaid periods remain held. */
export function upcomingOverheadBills(data:OverheadDashboardData,projectIds?:Set<string>,rate=DEFAULT_ROBUX_TO_USD):FlowBreakdownRow[]{
 return forecastOverhead(data,2,true).filter(row=>(!projectIds||projectIds.has(row.projectId))&&row.forecast!==null&&row.forecast>0).map(row=>({
  id:`overhead:${row.scheduleId}:${row.dueOn}`,scheduleId:row.scheduleId,projectId:row.projectId,kind:'forecast',status:'SCHEDULED',label:row.name,project:data.projects.find(p=>p.id===row.projectId)?.studioName??'Overhead',dueDate:row.dueOn,amount:cents(amountToUsd(row.forecast!,row.currency,rate))/100,
  notes:`Scheduled estimate, not approved pay. ${row.needsReview?'Confirmation required. ':''}${data.schedules.find(s=>s.id===row.scheduleId)?.notes??''}`,
 }));
}

import {cents} from './money';
import type {FlowBreakdown,FlowBreakdownRow} from './flow-breakdown';
import type {AdvertisingGameCost} from './advertising';

export type ActualProjectCost={id:string;name:string;paid:number;bills:number;ads:number;amount:number;rows:FlowBreakdownRow[];reports:AdvertisingGameCost[];hasUsdReport:boolean;recordedAdsFallback:boolean;adCredits:number};
/** Report views overlap. Prefer Default per account/game/unit; never add AllUsers to it. */
export function preferredAdReports(reports:AdvertisingGameCost[]){
 const selected=new Map<string,AdvertisingGameCost>();
 for(const row of reports){const key=JSON.stringify([row.sourceAccountId,row.universeId,row.currency]);const old=selected.get(key);if(!old||row.reportView==='Default')selected.set(key,row);}
 return [...selected.values()];
}

/** Cost analysis only. Reported delivery replaces attributed ledger ads; it never changes cash. */
export function actualProjectCosts(breakdown:FlowBreakdown){
 const groups=new Map<string,ActualProjectCost>();
 const group=(id:string,name:string)=>{let g=groups.get(id);if(!g){g={id,name,paid:0,bills:0,ads:0,amount:0,rows:[],reports:[],hasUsdReport:false,recordedAdsFallback:false,adCredits:0};groups.set(id,g);}return g;};
 const unassignedAdPayments:FlowBreakdownRow[]=[];
 for(const report of preferredAdReports(breakdown.reportedAds??[])){
  const id=report.projectId??`unmapped:${report.sourceAccountId}:${report.universeId}`,name=report.projectName??report.label;
  const g=group(id,name);g.reports.push(report);
  if(report.currency==='Ad Credit'){g.adCredits+=cents(report.amount);continue;}
  g.hasUsdReport=true;g.ads+=cents(report.amount);
  g.rows.push({id:`report:${report.sourceAccountId}:${report.universeId}:USD`,projectId:report.projectId??undefined,project:name,label:'Actual ads · '+report.reportView,amount:cents(report.amount)/100,kind:'reported-ad',costType:'advertising',status:'REPORTED',notes:[report.firstReportDate&&report.lastReportDate?`${report.firstReportDate} to ${report.lastReportDate}.`:'Imported report dates.',`Account ${report.sourceAccountId}. Funding source unknown. Reported ad delivery, not another payment.`].join(' ')});
 }
 for(const row of [...breakdown.paid??[],...breakdown.bills]){
  if(row.kind!=='paid'&&row.kind!=='bill'||cents(row.amount)<=0)continue;
  const isAd=row.costType==='advertising';
  if(isAd&&!row.attributedProjectId){unassignedAdPayments.push(row);continue;}
  const id=row.attributedProjectId??row.projectId??row.project??'other';
  const g=group(id,row.attributedProject??row.project??'Other recorded costs');
  if(isAd){if(g.hasUsdReport)continue;g.ads+=cents(row.amount);g.recordedAdsFallback=true;}
  else g[row.kind==='paid'?'paid':'bills']+=cents(row.amount);
  g.rows.push(row);
 }
 const projects=[...groups.values()].map(g=>({...g,paid:g.paid/100,bills:g.bills/100,ads:g.ads/100,adCredits:g.adCredits/100,amount:(g.paid+g.bills+g.ads)/100})).filter(g=>g.amount>0||g.reports.length>0).sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name));
 return {projects,total:projects.reduce((n,g)=>n+cents(g.amount),0)/100,unassignedAdPayments,hasReports:(breakdown.reportedAds?.length??0)>0};
}

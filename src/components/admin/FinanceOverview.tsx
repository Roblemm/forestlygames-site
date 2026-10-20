import {getDb} from "@/db";
import {bankReconciliationAccounts} from "@/db/schema";
import {getGmgFunding} from "@/lib/budget/funding";
import {cents} from "@/lib/budget/money";
import {studioToday} from "@/lib/budget/finance-dates";
import {getCachedGmgKpis,getCachedHomeCommandStats,getCachedDueSoon,getCachedAgreementNeedsReview,getCachedProjectBudgetPressure,getCachedOverheadBudgetPressure,getCachedStudioProjectGrid} from "@/lib/admin/cached/overview";
import {getCachedCommitmentsAdminList} from "@/lib/admin/cached/commitments";
import {FinancePageHeader} from "./FinancePageHeader";
import {FinanceAttention} from "./FinanceAttention";
import {GmgKpiVisualBoard,GmgBudgetDetails,type GmgKpiVisualProps} from "./GmgKpiVisualBoard";
import {OverviewBudgetPressureView,OverviewGmgGridView} from "./OverviewDetailViews";

export async function FinanceOverview(){
 const [gmg,funding,stats,payments,reviews,bills,bankAccounts,pressure,overheadPressure,grid]=await Promise.all([
  getCachedGmgKpis(),getGmgFunding(),getCachedHomeCommandStats(),getCachedDueSoon(14,true),getCachedAgreementNeedsReview(),getCachedCommitmentsAdminList(null),
  getDb().select({label:bankReconciliationAccounts.label,asOfDate:bankReconciliationAccounts.asOfDate}).from(bankReconciliationAccounts),
  getCachedProjectBudgetPressure(),getCachedOverheadBudgetPressure(),getCachedStudioProjectGrid(),
 ]);
 const today=studioToday();
 const dateLabel=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Indiana/Indianapolis",day:"numeric",month:"short",year:"numeric"}).format(new Date());
 const paymentChoices=bills.filter(row=>row.status==="APPROVED"&&cents(row.amount)>cents(row.totalPaid)).map(row=>({id:row.id,projectId:row.projectId,projectName:row.projectName,personLabel:row.personLabel,remaining:(cents(row.amount)-cents(row.totalPaid))/100,currency:row.currency??"USD",studioName:row.studioName}));
 const data:GmgKpiVisualProps|null=gmg?{...gmg,funding,fundingReceivedVerified:funding.fundingReceivedTotal!==null,bankStatementDate:bankAccounts.filter(account=>/bluevine/i.test(account.label)).sort((a,b)=>b.asOfDate.localeCompare(a.asOfDate))[0]?.asOfDate??null,hideDetails:true}:null;
 return <div className="finance-overview"><FinancePageHeader bills={paymentChoices}/><section className="finance-studio-section" aria-labelledby="gmg-finance-heading"><div className="finance-section-heading"><div><h2 id="gmg-finance-heading">Moonlit Studio finances</h2><span className="finance-studio">PartnerStudio</span></div><time dateTime={today}>{dateLabel}</time></div>{data?<GmgKpiVisualBoard {...data}/>:<p>Configure the PartnerStudio studio budget in settings to show the finance summary.</p>}</section><FinanceAttention payments={payments} reviews={reviews} owed={stats.stillOweTotalUsd} today={today}/>{data&&<GmgBudgetDetails {...data}><OverviewBudgetPressureView pressure={pressure} overheadPressure={overheadPressure}/><OverviewGmgGridView gmgGrid={grid}/></GmgBudgetDetails>}</div>;
}

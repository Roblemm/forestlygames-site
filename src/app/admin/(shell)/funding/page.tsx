import {getCachedGmgKpis} from "@/lib/admin/cached/overview";
import {studioOverviewTotals} from "@/lib/budget/studio-overview";
import {cents} from "@/lib/budget/money";
import {redirect} from "next/navigation";
import {canAccessOwnerArea,requireAdminPermissionContext} from "@/lib/admin/permissions";
import {getGmgFunding} from "@/lib/budget/funding";
import {GmgFundingPanel} from "@/components/admin/GmgFundingPanel";
import {OpsPageHeader} from "@/components/admin/ops-ui/OpsPageHeader";
export const metadata={title:"Funding"};
export default async function FundingPage(){
 const context=await requireAdminPermissionContext();if(!canAccessOwnerArea(context))redirect("/admin/projects");
 const [funding,gmg]=await Promise.all([getGmgFunding(),getCachedGmgKpis()]);
 const totals=gmg?studioOverviewTotals(gmg.categories,gmg.remainingGameReservations):null,allocated=totals?(cents(totals.paid)+cents(totals.owed)+cents(totals.future)+cents(gmg?.scheduledOverhead??0))/100:undefined;
 return <><OpsPageHeader title="Funding" subtitle="Received funding and Coffee’s itemized outstanding promise."/><GmgFundingPanel funding={funding} budgetUsed={allocated}/></>;
}

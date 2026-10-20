import {redirect} from "next/navigation";
import {canAccessOwnerArea,requireAdminPermissionContext} from "@/lib/admin/permissions";
import {getGmgFunding} from "@/lib/budget/funding";
import {GmgFundingPanel} from "@/components/admin/GmgFundingPanel";
import {OpsPageHeader} from "@/components/admin/ops-ui/OpsPageHeader";
export const metadata={title:"Funding"};
export default async function FundingPage(){
 const context=await requireAdminPermissionContext();if(!canAccessOwnerArea(context))redirect("/admin/projects");
 return <><OpsPageHeader title="Funding" subtitle="Received funding and Coffee’s itemized outstanding promise."/><GmgFundingPanel funding={await getGmgFunding()}/></>;
}

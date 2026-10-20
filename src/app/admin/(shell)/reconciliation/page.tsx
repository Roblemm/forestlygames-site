import {redirect} from "next/navigation";
import {canAccessOwnerArea,requireAdminPermissionContext} from "@/lib/admin/permissions";
import {getBankReconciliationData} from "@/lib/budget/queries/bank-reconciliation";
import {BankReconciliationPanel} from "@/components/admin/BankReconciliationPanel";
import {OpsPageHeader} from "@/components/admin/ops-ui/OpsPageHeader";
export const metadata={title:"Bank reconciliation"};
export default async function ReconciliationPage({searchParams}:{searchParams:Promise<{account?:string}>}){
  const context=await requireAdminPermissionContext();
  if(!canAccessOwnerArea(context))redirect("/admin/projects");
  const {account}=await searchParams;
  const data=await getBankReconciliationData(account);
  return <div className="space-y-7 pb-16"><OpsPageHeader emoji="🏦" title="Bank reconciliation" subtitle="Cash received, bank charges, and the payment records that explain them." helpTitle="Bank reconciliation" helpBody="Statement transactions establish cash movement. Payment matches connect existing records without creating another payment. Unreceived funding promises are not bank cash."/><BankReconciliationPanel data={data}/></div>;
}

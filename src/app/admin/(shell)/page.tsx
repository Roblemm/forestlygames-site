import {Suspense} from "react";
import {redirect} from "next/navigation";
import {FinanceOverview} from "@/components/admin/FinanceOverview";
import {AdminSectionSkeleton} from "@/components/admin/AdminSectionSkeleton";
import {canAccessOwnerArea,requireAdminPermissionContext} from "@/lib/admin/permissions";
export const metadata={title:"Overview"};
export default async function AdminDashboardPage(){
 const context=await requireAdminPermissionContext();if(!canAccessOwnerArea(context))redirect("/admin/projects");
 return <Suspense fallback={<div className="finance-loading" role="status" aria-label="Loading finance overview"><AdminSectionSkeleton rows={8}/></div>}><FinanceOverview/></Suspense>;
}

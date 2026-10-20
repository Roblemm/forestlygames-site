import { redirect } from "next/navigation";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { OverheadPanel } from "@/components/admin/OverheadPanel";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { getOverheadDashboardData } from "@/lib/budget/queries/overhead";

export const metadata = { title: "Overhead" };
export default async function OverheadPage() {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) redirect("/admin/projects");
  const data = await getOverheadDashboardData();
  return <div className="space-y-7 pb-16"><OpsPageHeader emoji="Running costs" title="Overhead" subtitle="Recorded costs, outstanding commitments, and recurring estimates with a chosen planning horizon." helpTitle="Overhead planning" helpBody="Overhead runs over time rather than against a fixed game budget. Recurring schedules estimate future charges only. They never create commitments or payments, change budget caps, or change the agreed funding position. Link an existing commitment to avoid forecasting its paid or outstanding period again." /><OverheadPanel data={data} /></div>;
}

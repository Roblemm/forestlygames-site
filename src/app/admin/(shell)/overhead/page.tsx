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
  return <div className="space-y-7 pb-16"><OpsPageHeader emoji="Running costs" title="Overhead" subtitle="Recorded costs, outstanding commitments, and recurring estimates with a chosen planning horizon." helpTitle="Overhead planning" helpBody="Overhead runs over time rather than against a fixed game budget. Scheduled costs through the end of next month are included in the cash plan, including past unpaid occurrences. Preparing a bill creates a planned record, not approval or payment. Explicit period links prevent double-counting." /><OverheadPanel data={data} /></div>;
}

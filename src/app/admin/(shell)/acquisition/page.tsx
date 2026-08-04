import { redirect } from "next/navigation";

import { AcquisitionComparison } from "@/components/admin/AcquisitionComparison";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Acquisition" };

export default async function AcquisitionPage() {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) redirect("/admin/projects");

  return <div className="space-y-8 pb-16"><OpsPageHeader emoji="Growth" title="Acquisition comparison" subtitle="Compare new-player funnel signals across your Roblox games." helpTitle="Acquisition comparison" helpBody="Choose a date window, then keep the games you want side by side. The Roblox API key stays on the server and is never exposed to the browser." /><AcquisitionComparison /></div>;
}

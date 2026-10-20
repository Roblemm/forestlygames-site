import { redirect } from "next/navigation";

import { AdvertisingPanel } from "@/components/admin/AdvertisingPanel";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { getAdvertisingDashboardData } from "@/lib/budget/queries/advertising";

export const metadata = { title: "Advertising" };

export default async function AdvertisingPage() {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) redirect("/admin/projects");
  const data = await getAdvertisingDashboardData();

  return (
    <div className="space-y-7 pb-16">
      <OpsPageHeader
        emoji="Marketing"
        title="Advertising"
        subtitle="Reported game costs and the funding trail, together in one place."
        helpTitle="Advertising"
        helpBody="Advertising is a separate studio budget. Reports attribute costs to games; payment funding details identify who actually paid. Historical reports do not establish a funding or repayment obligation or change existing budget totals. The agreed baseline keeps its original funding position."
      />
      <AdvertisingPanel data={data} />
    </div>
  );
}

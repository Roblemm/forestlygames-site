import { Suspense } from "react";
import { redirect } from "next/navigation";

import { HomeCommandCenter } from "@/components/admin/HomeCommandCenter";
import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import {
  OverviewAgreementsSection,
  OverviewBudgetPressureSection,
  OverviewDueSoonSection,
  OverviewGmgGridSection,
  OverviewGmgSection,
} from "@/components/admin/OverviewSections";

export const metadata = {
  title: "Home",
};

export default async function AdminDashboardPage() {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) {
    redirect("/admin/projects");
  }

  return (
    <div className="space-y-12 pb-16">
      <Suspense fallback={<AdminSectionSkeleton rows={4} />}>
        <HomeCommandCenter />
      </Suspense>

      <div id="gmg-budget">
        <Suspense fallback={<AdminSectionSkeleton rows={6} />}>
          <OverviewGmgSection />
        </Suspense>
      </div>

      <Suspense fallback={<AdminSectionSkeleton rows={5} />}>
        <OverviewDueSoonSection />
      </Suspense>

      <Suspense fallback={<AdminSectionSkeleton rows={3} />}>
        <OverviewAgreementsSection />
      </Suspense>

      <Suspense fallback={<AdminSectionSkeleton rows={8} />}>
        <OverviewBudgetPressureSection />
      </Suspense>

      <Suspense fallback={<AdminSectionSkeleton rows={5} />}>
        <OverviewGmgGridSection />
      </Suspense>
    </div>
  );
}

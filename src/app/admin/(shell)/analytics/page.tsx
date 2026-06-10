import { Suspense } from "react";

import {
  MonthlySpendSection,
  ReleaseTimelineSection,
  UnreleasedActiveSpanSection,
} from "@/components/admin/analytics/AnalyticsSections";
import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { HELP, PAGE_TITLES } from "@/lib/ops/ui-copy";

export const metadata = {
  title: "Reports",
};

export default function AdminAnalyticsPage() {
  const year = new Date().getFullYear();

  return (
    <div className="space-y-12 pb-16">
      <OpsPageHeader
        emoji={PAGE_TITLES.reports.emoji}
        title={PAGE_TITLES.reports.title}
        subtitle={`Spending and release timing for ${year}`}
        helpTitle={PAGE_TITLES.reports.title}
        helpBody={HELP.reports}
      />

      <Suspense fallback={<AdminSectionSkeleton rows={6} />}>
        <ReleaseTimelineSection year={year} />
      </Suspense>

      <Suspense fallback={<AdminSectionSkeleton rows={8} />}>
        <MonthlySpendSection year={year} />
      </Suspense>

      <Suspense fallback={<AdminSectionSkeleton rows={6} />}>
        <UnreleasedActiveSpanSection />
      </Suspense>
    </div>
  );
}

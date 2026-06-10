import { unstable_cache } from "next/cache";

import {
  getMonthlySpendByProject,
  getReleaseTimelineForYear,
  getUnreleasedActiveSpans,
} from "@/lib/analytics/queries";
import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";

const revalidate = ADMIN_CACHE_SECONDS;

export const getCachedReleaseTimeline = unstable_cache(
  async (year: number) => getReleaseTimelineForYear(year),
  ["admin-release-timeline"],
  { tags: [adminCacheTags.analytics, adminCacheTags.projects], revalidate },
);

export const getCachedMonthlySpendByProject = unstable_cache(
  async (year: number) => getMonthlySpendByProject(year),
  ["admin-monthly-spend"],
  { tags: [adminCacheTags.analytics, adminCacheTags.payments, adminCacheTags.projects], revalidate },
);

export const getCachedUnreleasedActiveSpans = unstable_cache(
  async () => getUnreleasedActiveSpans(),
  ["admin-unreleased-active-spans"],
  { tags: [adminCacheTags.analytics, adminCacheTags.projects], revalidate },
);

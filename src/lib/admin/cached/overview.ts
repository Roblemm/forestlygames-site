import { unstable_cache } from "next/cache";

import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";
import { getHomeCommandStats } from "@/lib/budget/queries/home-stats";
import {
  getAgreementNeedsReview,
  getDueSoon,
  getGmgKpis,
  getOverheadBudgetPressure,
  getProjectBudgetPressure,
  getStudioProjectGrid,
} from "@/lib/budget/queries/overview";

const revalidate = ADMIN_CACHE_SECONDS;

export const getCachedGmgKpis = unstable_cache(
  async () => getGmgKpis(),
  ["admin-gmg-kpis","whole-budget-game-attribution-v4"],
  { tags: [adminCacheTags.overview, adminCacheTags.settings], revalidate },
);

export const getCachedDueSoon = unstable_cache(
  async (days: number, includeOverdue = false) => getDueSoon(days, includeOverdue),
  ["admin-due-soon"],
  { tags: [adminCacheTags.overview, adminCacheTags.commitments], revalidate },
);

export const getCachedAgreementNeedsReview = unstable_cache(
  async () => getAgreementNeedsReview(),
  ["admin-agreement-review","settled-v2"],
  { tags: [adminCacheTags.overview, adminCacheTags.commitments], revalidate },
);

export const getCachedProjectBudgetPressure = unstable_cache(
  async () => getProjectBudgetPressure(),
  ["admin-budget-pressure", "ads-columns-v2"],
  { tags: [adminCacheTags.overview, adminCacheTags.projects], revalidate },
);

export const getCachedOverheadBudgetPressure = unstable_cache(
  async () => getOverheadBudgetPressure(),
  ["admin-overhead-pressure"],
  { tags: [adminCacheTags.overview], revalidate },
);

export const getCachedStudioProjectGrid = unstable_cache(
  async () => getStudioProjectGrid(),
  ["admin-studio-grid", "ads-columns-v2"],
  { tags: [adminCacheTags.overview, adminCacheTags.projects], revalidate },
);

export const getCachedHomeCommandStats = unstable_cache(
  async () => getHomeCommandStats(),
  ["admin-home-command-stats"],
  { tags: [adminCacheTags.overview, adminCacheTags.commitments, adminCacheTags.projects], revalidate },
);

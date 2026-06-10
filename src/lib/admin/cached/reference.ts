import { unstable_cache } from "next/cache";

import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";
import {
  getBudgetSettingsMap,
  getFundingSources,
  getLedgerAccounts,
  getProjectsForFilter,
  getResourceLines,
} from "@/lib/budget/queries/reference";

const revalidate = ADMIN_CACHE_SECONDS;

export const getCachedBudgetSettingsMap = unstable_cache(
  async () => getBudgetSettingsMap(),
  ["admin-budget-settings"],
  { tags: [adminCacheTags.reference, adminCacheTags.settings], revalidate: 120 },
);

export const getCachedLedgerAccounts = unstable_cache(
  async () => getLedgerAccounts(),
  ["admin-ledger-accounts"],
  { tags: [adminCacheTags.reference, adminCacheTags.resources, adminCacheTags.settings], revalidate: 120 },
);

export const getCachedFundingSources = unstable_cache(
  async () => getFundingSources(),
  ["admin-funding-sources"],
  { tags: [adminCacheTags.reference, adminCacheTags.settings], revalidate: 120 },
);

export const getCachedProjectsForFilter = unstable_cache(
  async () => getProjectsForFilter(),
  ["admin-projects-filter"],
  { tags: [adminCacheTags.projects, adminCacheTags.commitments], revalidate },
);

export const getCachedResourceLines = unstable_cache(
  async () => getResourceLines(),
  ["admin-resource-lines"],
  { tags: [adminCacheTags.resources], revalidate: 120 },
);

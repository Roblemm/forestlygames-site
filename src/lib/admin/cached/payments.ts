import { unstable_cache } from "next/cache";

import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";
import { getPaymentsHistory } from "@/lib/budget/queries/payments-history";

const revalidate = ADMIN_CACHE_SECONDS;

export const getCachedPaymentsHistory = unstable_cache(
  async (limit: number, projectId: string | null) => getPaymentsHistory(limit, projectId),
  ["admin-payments-history"],
  { tags: [adminCacheTags.payments, adminCacheTags.overview], revalidate },
);

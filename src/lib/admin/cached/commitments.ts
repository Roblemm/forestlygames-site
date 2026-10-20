import { unstable_cache } from "next/cache";

import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";
import { getCommitmentsAdminList } from "@/lib/budget/queries/commitments-admin";

const revalidate = ADMIN_CACHE_SECONDS;

export const getCachedCommitmentsAdminList = unstable_cache(
  async (projectId: string | null) => getCommitmentsAdminList(projectId),
  ["admin-commitments-list","settled-v2"],
  { tags: [adminCacheTags.commitments, adminCacheTags.overview], revalidate },
);

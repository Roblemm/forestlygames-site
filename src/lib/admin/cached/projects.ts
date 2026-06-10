import { unstable_cache } from "next/cache";

import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";
import { getProjectsWithStudios } from "@/lib/budget/queries/projects-list";
import { getStudios } from "@/lib/budget/queries/reference";

const revalidate = ADMIN_CACHE_SECONDS;

export const getCachedProjectsWithStudios = unstable_cache(
  async (includeArchived: boolean) => getProjectsWithStudios({ includeArchived }),
  ["admin-projects-list"],
  { tags: [adminCacheTags.projects, adminCacheTags.overview], revalidate },
);

export const getCachedStudios = unstable_cache(
  async () => getStudios(),
  ["admin-studios"],
  { tags: [adminCacheTags.reference], revalidate: 300 },
);

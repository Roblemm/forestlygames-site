import { unstable_cache } from "next/cache";

import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";
import { getProjectById, getCommitmentsWithPaymentsForProject } from "@/lib/budget/queries/project-detail";
import { getBudgetSettingsMap, getFundingSources, getLedgerAccounts } from "@/lib/budget/queries/reference";
import { getProjectActivityLog } from "@/lib/ops/project-activity";

const revalidate = ADMIN_CACHE_SECONDS;

export const getCachedProjectById = unstable_cache(
  async (id: string) => getProjectById(id),
  ["admin-project-by-id"],
  { tags: [adminCacheTags.projects], revalidate },
);

export const getCachedCommitmentsWithPaymentsForProject = unstable_cache(
  async (projectId: string) => getCommitmentsWithPaymentsForProject(projectId),
  ["admin-project-commitments"],
  { tags: [adminCacheTags.projects], revalidate },
);

export const getCachedProjectActivityLog = unstable_cache(
  async (projectId: string) => getProjectActivityLog(projectId),
  ["admin-project-activity"],
  { tags: [adminCacheTags.projects], revalidate },
);

export async function getCachedProjectDetailBundle(projectId: string) {
  const cachedBundle = unstable_cache(
    async () => {
      const [projectData, commitmentRows, accounts, activity, fundingSources, settings] = await Promise.all([
        getProjectById(projectId),
        getCommitmentsWithPaymentsForProject(projectId),
        getLedgerAccounts(),
        getProjectActivityLog(projectId),
        getFundingSources(),
        getBudgetSettingsMap(),
      ]);
      return { projectData, commitmentRows, accounts, activity, fundingSources, settings };
    },
    [`admin-project-bundle-${projectId}`],
    { tags: [adminCacheTags.project(projectId), adminCacheTags.projects, adminCacheTags.overview], revalidate },
  );
  return cachedBundle();
}

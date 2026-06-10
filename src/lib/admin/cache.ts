import { updateTag } from "next/cache";

/** Seconds to keep admin read queries in the Next.js data cache between mutations. */
export const ADMIN_CACHE_SECONDS = 30;

export const adminCacheTags = {
  overview: "admin-overview",
  analytics: "admin-analytics",
  projects: "admin-projects",
  project: (id: string) => `admin-project-${id}`,
  commitments: "admin-commitments",
  payments: "admin-payments",
  resources: "admin-resources",
  settings: "admin-settings",
  reference: "admin-reference",
  activity: "admin-activity",
} as const;

/** Invalidate cached admin reads after a server action write. */
export function revalidateAdminCache(...tags: string[]) {
  const unique = [...new Set(tags)];
  for (const tag of unique) {
    updateTag(tag);
  }
}

export function revalidateAllAdminProjectData(projectId?: string) {
  revalidateAdminCache(
    adminCacheTags.overview,
    adminCacheTags.analytics,
    adminCacheTags.projects,
    adminCacheTags.commitments,
    adminCacheTags.payments,
    adminCacheTags.settings,
    adminCacheTags.reference,
    adminCacheTags.activity,
    ...(projectId ? [adminCacheTags.project(projectId)] : []),
  );
}

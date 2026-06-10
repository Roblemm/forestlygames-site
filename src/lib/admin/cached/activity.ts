import { unstable_cache } from "next/cache";

import { ADMIN_CACHE_SECONDS, adminCacheTags } from "@/lib/admin/cache";
import { getAdminActivityActors, getAdminActivityLog } from "@/lib/ops/admin-activity";

const revalidate = ADMIN_CACHE_SECONDS;

export async function getCachedAdminActivityLog(filter?: {
  actorUserId?: string | null;
  actorLabel?: string | null;
}) {
  const cacheKey = filter?.actorUserId
    ? `uid:${filter.actorUserId}`
    : filter?.actorLabel
      ? `lbl:${filter.actorLabel}`
      : "all";
  const cached = unstable_cache(
    async () =>
      getAdminActivityLog({
        actorUserId: filter?.actorUserId,
        actorLabel: filter?.actorLabel,
        limit: 300,
      }),
    ["admin-activity-log", cacheKey],
    { tags: [adminCacheTags.activity], revalidate },
  );
  return cached();
}

export const getCachedAdminActivityActors = unstable_cache(
  async () => getAdminActivityActors(),
  ["admin-activity-actors"],
  { tags: [adminCacheTags.activity], revalidate },
);

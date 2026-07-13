import Link from "next/link";
import { redirect } from "next/navigation";

import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { getCachedAdminActivityActors, getCachedAdminActivityLog } from "@/lib/admin/cached/activity";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { EMPTY_STATES, HELP, PAGE_TITLES } from "@/lib/ops/ui-copy";
import { formatAdminDateTime, toIsoTimestamp } from "@/lib/format-admin";
import { describeAdminActivityEntry } from "@/lib/ops/activity-display";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Activity",
};

type PageProps = { searchParams?: Promise<{ user?: string }> };

function parseActorFilter(raw?: string): { actorUserId?: string; actorLabel?: string } {
  const v = raw?.trim();
  if (!v) return {};
  if (v.startsWith("uid:")) return { actorUserId: v.slice(4) };
  if (v.startsWith("lbl:")) return { actorLabel: decodeURIComponent(v.slice(4)) };
  return { actorUserId: v };
}

function actorFilterValue(actorUserId: string | null, actorLabel: string): string {
  return actorUserId ? `uid:${actorUserId}` : `lbl:${encodeURIComponent(actorLabel)}`;
}

export default async function AdminActivityPage({ searchParams }: PageProps) {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) {
    redirect("/admin/projects");
  }

  const params = (await searchParams) ?? {};
  const filter = parseActorFilter(params.user);
  const filterValue = params.user?.trim() || "";

  const [entries, actors] = await Promise.all([
    getCachedAdminActivityLog(filter),
    getCachedAdminActivityActors(),
  ]);

  const selectedActor =
    filter.actorUserId != null
      ? actors.find((a) => a.actorUserId === filter.actorUserId)
      : filter.actorLabel
        ? actors.find((a) => a.actorLabel === filter.actorLabel)
        : null;

  return (
    <div className="space-y-8 pb-16">
      <OpsPageHeader
        emoji={PAGE_TITLES.activity.emoji}
        title={PAGE_TITLES.activity.title}
        subtitle={
          selectedActor
            ? `Changes by ${selectedActor.actorLabel}`
            : "What changed across Ops"
        }
        helpTitle={PAGE_TITLES.activity.title}
        helpBody={HELP.activity}
      />

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[220px] flex-col gap-1 text-sm text-zinc-400">
          Filter by user
          <select
            name="user"
            defaultValue={filterValue}
            className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100"
          >
            <option value="">All users</option>
            {actors.map((a) => (
              <option
                key={`${a.actorUserId ?? ""}:${a.actorLabel}`}
                value={actorFilterValue(a.actorUserId, a.actorLabel)}
              >
                {a.actorLabel}
                {a.count > 0 ? ` (${a.count})` : ""}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded bg-zinc-800 px-4 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-700"
        >
          Apply
        </button>
        {filterValue ? (
          <Link
            href="/admin/activity"
            className="rounded border border-zinc-700 px-4 py-1.5 text-sm text-zinc-400 hover:text-zinc-200"
          >
            Clear filter
          </Link>
        ) : null}
      </form>

      {entries.length === 0 ? (
        <p className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">
          {EMPTY_STATES.noActivity}
        </p>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) => {
            const createdAtIso = toIsoTimestamp(entry.createdAt);
            const projectLabel = entry.projectName ?? (entry.projectId ? "Project" : null);
            const description = describeAdminActivityEntry(entry);

            return (
              <li
                key={entry.id}
                className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 px-4 py-4 sm:px-5 sm:py-5"
              >
                <p className="text-[15px] leading-relaxed text-zinc-100">{description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm text-zinc-500">
                  <time className="tabular-nums text-zinc-500">{formatAdminDateTime(createdAtIso)}</time>
                  <span aria-hidden className="text-zinc-700">
                    ·
                  </span>
                  <Link
                    href={`/admin/activity?user=${encodeURIComponent(actorFilterValue(entry.actorUserId, entry.actorLabel))}`}
                    className="font-medium text-emerald-400/90 hover:text-emerald-300"
                  >
                    {entry.actorLabel}
                  </Link>
                  {projectLabel ? (
                    <>
                      <span aria-hidden className="text-zinc-700">
                        ·
                      </span>
                      {entry.projectId ? (
                        <Link
                          href={`/admin/projects/${entry.projectId}`}
                          className="rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-0.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white"
                        >
                          {projectLabel}
                        </Link>
                      ) : (
                        <span className="rounded-md border border-zinc-800/80 bg-zinc-900/50 px-2 py-0.5 text-xs text-zinc-500">
                          {projectLabel}
                        </span>
                      )}
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

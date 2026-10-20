import {PROJECT_WORK_VIEWS,parseProjectWorkTab,projectWorkTab,type ProjectWorkTab} from "@/lib/ops/project-status";
import Link from "next/link";
import { Suspense } from "react";

import { archiveProjectAction, createProjectAction } from "@/app/admin/actions/projects";
import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";
import { ColumnHint } from "@/components/admin/ColumnHint";
import { GameProjectCard } from "@/components/admin/GameProjectCard";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { OpsShowDetails } from "@/components/admin/ops-ui/OpsShowDetails";
import { ProjectOpsFields } from "@/components/admin/ProjectOpsFields";
import { GameProjectStatusPill, ProjectPill, projectRowToneClass, projectStatusSortKey } from "@/components/admin/ProjectPill";
import { StudioBadge } from "@/components/admin/StudioBadge";
import { getCachedProjectsWithStudios, getCachedStudios } from "@/lib/admin/cached/projects";
import { isOverheadProjectName } from "@/lib/admin/action-utils";
import { requireAdminPermissionContext } from "@/lib/admin/permissions";
import { toNumber } from "@/lib/budget/numbers";
import { formatAdminDate } from "@/lib/format-admin";
import { formatUsd } from "@/lib/format-money";
import {
  COLUMN_LABELS,
  EMPTY_STATES,
  FILTER_LABELS,
  HELP,
  PAGE_TITLES,
  QUICK_ACTIONS,
} from "@/lib/ops/ui-copy";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Games",
};

type ProjectSortMode = "created" | "deadline";

type PageProps = { searchParams?: Promise<{ studio?: string; includeArchived?: string; sort?: string; work?: string }> };

function ProjectsList({
  projects,
  emptyMessage,
  sortMode,
  canManageProjects,
}: {
  projects: Awaited<ReturnType<typeof getCachedProjectsWithStudios>>;
  emptyMessage: string;
  sortMode: ProjectSortMode;
  canManageProjects: boolean;
}) {
  if (projects.length === 0) {
    return <p className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">{emptyMessage}</p>;
  }
  const sorted = [...projects].sort((a, b) => compareProjectsByStatus(a, b, sortMode));
  return (
    <div className="space-y-3">
      {sorted.map((p) => (
        <GameProjectCard
          key={p.id}
          project={{
            id: p.id,
            name: p.name,
            status: p.status,
            createdAt: p.createdAt,
            studioSlug: p.studioSlug,
            studioName: p.studioName,
            isOverhead: p.isOverhead || isOverheadProjectName(p.name),
            isAdvertising: p.isAdvertising,
            targetDeadline: p.targetDeadline,
            projectLead: p.projectLead,
            projectBudgetAmount: p.projectBudgetAmount,
            livePaidUsd: p.livePaidUsd,
            liveOpenObligationsUsd: p.liveOpenObligationsUsd,
            livePlannedUsd: p.livePlannedUsd,
            adPaidUsd: p.adPaidUsd,
            adApprovedUsd: p.adApprovedUsd,
            adPlannedUsd: p.adPlannedUsd,
            adUntrackedUsd: p.adUntrackedUsd,
            adReportedUsd: p.adReportedUsd,
            adRecordedNativeUsd: p.adRecordedNativeUsd,
            archivedAt: p.archivedAt,
          }}
          canEditSettings={canManageProjects}
          archiveAction={
            canManageProjects && p.archivedAt == null ? (
              <form action={archiveProjectAction.bind(null, p.id)}>
                <button
                  type="submit"
                  className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
                >
                  <span className="block leading-tight">{QUICK_ACTIONS.archive}</span>
                </button>
              </form>
            ) : undefined
          }
        />
      ))}
    </div>
  );
}

type ProjectListRow = Awaited<ReturnType<typeof getCachedProjectsWithStudios>>[number];

function projectCreatedTime(project: ProjectListRow): number {
  const createdAt = project.createdAt instanceof Date ? project.createdAt : new Date(project.createdAt);
  const time = createdAt.getTime();
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
}

function projectDeadlineTime(project: ProjectListRow): number {
  if (!project.targetDeadline) return Number.POSITIVE_INFINITY;
  const deadline = new Date(project.targetDeadline);
  const time = deadline.getTime();
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

function formatProjectCreatedDate(project: ProjectListRow): string {
  const createdAt = project.createdAt instanceof Date ? project.createdAt : new Date(project.createdAt);
  return Number.isFinite(createdAt.getTime()) ? formatAdminDate(createdAt.toISOString().slice(0, 10)) : "-";
}

function normalizeProjectSortMode(sort: string | undefined): ProjectSortMode {
  return sort === "deadline" ? "deadline" : "created";
}

function compareProjectsByStatus(a: ProjectListRow, b: ProjectListRow, sortMode: ProjectSortMode): number {
  const statusDiff = projectStatusSortKey(a.status) - projectStatusSortKey(b.status);
  if (statusDiff !== 0) return statusDiff;

  if (sortMode === "deadline") {
    const deadlineDiff = projectDeadlineTime(a) - projectDeadlineTime(b);
    if (deadlineDiff !== 0) return deadlineDiff;
  }

  const createdDiff = projectCreatedTime(b) - projectCreatedTime(a);
  if (createdDiff !== 0) return createdDiff;

  return a.name.localeCompare(b.name);
}

function ProjectsTable({
  projects,
  emptyMessage,
  sortMode,
}: {
  projects: Awaited<ReturnType<typeof getCachedProjectsWithStudios>>;
  emptyMessage: string;
  sortMode: ProjectSortMode;
}) {
  const onlyOverhead = projects.every((project) => project.isOverhead || isOverheadProjectName(project.name));
  if (projects.length === 0) {
    return <p className="text-sm text-zinc-500">{emptyMessage}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-700/50 bg-zinc-900/30">
      <table className="min-w-[980px] text-left text-sm">
        <thead className="border-b border-zinc-700/50 bg-zinc-900/80 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          <tr>
            <th className="px-3 py-3">{COLUMN_LABELS.studio}</th>
            <th className="px-3 py-3">{COLUMN_LABELS.game}</th>
            <th className="px-3 py-3">{COLUMN_LABELS.status}</th>
            <th className="px-3 py-3">Created</th>
            <th className="px-3 py-3">{COLUMN_LABELS.deadline}</th>
            <th className="px-3 py-3">{COLUMN_LABELS.lead}</th>
            <th className="px-3 py-3 text-right">{COLUMN_LABELS.paid}</th>
            <th className="px-3 py-3 text-right">Agreed + planned</th>
            <th className="px-3 py-3 text-right">{onlyOverhead ? "Cost planning" : COLUMN_LABELS.budgetLeft}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/80">
          {[...projects]
            .sort((a, b) => compareProjectsByStatus(a, b, sortMode))
            .map((p) => {
              const budget = p.projectBudgetAmount != null ? toNumber(p.projectBudgetAmount) : null;
              const budgetLeft =
                budget != null ? budget - p.livePaidUsd - p.liveOpenObligationsUsd - (p.adPaidUsd ?? 0) - (p.adApprovedUsd ?? 0) - (p.adPlannedUsd ?? 0) : null;
              const createdDate = formatProjectCreatedDate(p);
              return (
                <tr key={p.id} className={`hover:bg-zinc-800/30 ${projectRowToneClass(p.status, p.archivedAt != null)}`}>
                  <td className="px-3 py-3">
                    <StudioBadge slug={p.studioSlug} name={p.studioName} href={`/admin/projects?studio=${encodeURIComponent(p.studioSlug)}`} />
                  </td>
                  <td className="px-3 py-3">
                    <ProjectPill projectId={p.id} name={p.name} href={`/admin/projects/${p.id}`} />
                  </td>
                  <td className="px-3 py-3"><GameProjectStatusPill status={p.status} /></td>
                  <td className="px-3 py-3 text-zinc-400">{createdDate}</td>
                  <td className="px-3 py-3 text-zinc-400">{p.targetDeadline ? formatAdminDate(p.targetDeadline) : "—"}</td>
                  <td className="px-3 py-3 text-zinc-400">{p.projectLead?.trim() || "—"}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatUsd(p.livePaidUsd)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatUsd(p.liveOpenObligationsUsd)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {p.isOverhead || isOverheadProjectName(p.name) ? <Link href={p.isAdvertising ? "/admin/advertising" : "/admin/overhead"} className="text-emerald-300">{p.isAdvertising ? "Advertising ledger" : "Overhead forecast"}</Link> : budgetLeft != null ? (budgetLeft < 0 ? `${formatUsd(-budgetLeft)} over` : formatUsd(budgetLeft)) : "—"}
                  </td>
                </tr>
              );
            })}
        </tbody>
      </table>
    </div>
  );
}

function projectsHref({
  studioFilter,
  includeArchived,
  sortMode, workView,
}: {
  studioFilter: string;
  includeArchived: boolean;
  sortMode: ProjectSortMode; workView:ProjectWorkTab;
}): string {
  const params = new URLSearchParams();
  if (studioFilter) params.set("studio", studioFilter);
  if (includeArchived) params.set("includeArchived", "1");
  if (sortMode !== "created") params.set("sort", sortMode);
  if(workView!=="active")params.set("work",workView);
  const q = params.toString();
  return q ? `/admin/projects?${q}` : "/admin/projects";
}

function ProjectSortControls({
  sortMode,
  studioFilter,
  includeArchived, workView,
}: {
  sortMode: ProjectSortMode;
  studioFilter: string;
  includeArchived: boolean; workView:ProjectWorkTab;
}) {
  const options: { mode: ProjectSortMode; label: string }[] = [
    { mode: "created", label: "Recently added" },
    { mode: "deadline", label: "Deadline" },
  ];

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/35 px-3 py-2">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Sort games</span>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = sortMode === option.mode;
          return (
            <Link
              key={option.mode}
              href={projectsHref({ studioFilter, includeArchived, sortMode: option.mode, workView })}
              aria-current={active ? "page" : undefined}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "border-emerald-600/70 bg-emerald-950/60 text-emerald-200"
                  : "border-zinc-700 bg-zinc-950/60 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
              }`}
            >
              {option.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

async function ProjectsPageContent({
  studioFilter,
  includeArchived,
  sortMode, workView,
}: {
  studioFilter: string;
  includeArchived: boolean;
  sortMode: ProjectSortMode; workView:ProjectWorkTab;
}) {
  const [projects, studios] = await Promise.all([
    getCachedProjectsWithStudios(includeArchived),
    getCachedStudios(),
  ]);
  const context = await requireAdminPermissionContext();
  const canManageProjects = context.accessibleProjectIds == null;
  const scopedProjects =
    context.accessibleProjectIds == null
      ? projects
      : projects.filter((project) => context.accessibleProjectIds?.includes(project.id));

  const filtered = studioFilter
    ? scopedProjects.filter((p) => p.studioSlug.toLowerCase() === studioFilter)
    : scopedProjects;
  const games = filtered.filter((p) => !p.isOverhead && !isOverheadProjectName(p.name));
  const overhead = filtered.filter((p) => p.isOverhead || isOverheadProjectName(p.name));

  const archiveToggleHref = (() => {
    const params = new URLSearchParams();
    if(workView!=="active")params.set("work",workView);
    if (studioFilter) params.set("studio", studioFilter);
    if (!includeArchived) params.set("includeArchived", "1");
    const q = params.toString();
    return q ? `/admin/projects?${q}` : includeArchived ? "/admin/projects" : "/admin/projects?includeArchived=1";
  })();

  return (
    <>
      <OpsPageHeader
        emoji={PAGE_TITLES.games.emoji}
        title={PAGE_TITLES.games.title}
        helpTitle={PAGE_TITLES.games.title}
        helpBody={HELP.games}
        actions={
          <Link
            href={archiveToggleHref}
            className="rounded-md border border-zinc-700 px-2.5 py-1 text-xs font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
          >
            {includeArchived ? FILTER_LABELS.hideArchived : FILTER_LABELS.showArchived}
          </Link>
        }
      />
      {studioFilter ? (
        <p className="mb-4 text-sm text-zinc-500">
          Filtered by studio <span className="font-medium text-zinc-300">{studioFilter}</span>.{" "}
          <Link href="/admin/projects" className="text-emerald-400 hover:text-emerald-300">
            Clear filter
          </Link>
        </p>
      ) : null}

      {canManageProjects ? (
      <details id="new-game" className="group mb-6 rounded-xl border border-zinc-800 bg-zinc-950/30">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-zinc-300 marker:hidden [&::-webkit-details-marker]:hidden">
          <span className="text-zinc-500 group-open:hidden">+ </span>
          <span className="hidden text-zinc-500 group-open:inline">- </span>
          {QUICK_ACTIONS.addGame}
        </summary>
        <div className="border-t border-zinc-800 px-4 pb-4 pt-2">
          <form action={createProjectAction} className="mt-2 grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="projectName">Game name</ColumnHint>
              <input required name="name" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="studio">Studio</ColumnHint>
              <select defaultValue={studios.find(s=>s.slug==="gmg")?.id} required name="owningStudioId" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100">
                {studios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <input type="hidden" name="fundingSourceId" value="" />
            <ProjectOpsFields showNotes />
            <p className="sm:col-span-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">Budget</p>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="projectBudgetUsd">USD budget</ColumnHint>
              <input name="projectBudgetAmount" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="robuxBudget">Robux budget</ColumnHint>
              <input name="robuxBudgetAlloc" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500">
                Create game
              </button>
            </div>
          </form>
        </div>
      </details>
      ) : null}

      <nav className="hq-tabs" aria-label="Game work views">{PROJECT_WORK_VIEWS.filter(v=>v.id!=="planning"||games.some(p=>projectWorkTab(p.status)==="planning")).map(v=><Link key={v.id} className="hq-work-tab" aria-current={workView===v.id?"page":undefined} href={projectsHref({studioFilter,includeArchived,sortMode,workView:v.id})}>{v.label} <span>{games.filter(p=>v.id==="all"||projectWorkTab(p.status,!!p.archivedAt)===v.id).length}</span></Link>)}</nav>
      <ProjectSortControls sortMode={sortMode} studioFilter={studioFilter} includeArchived={includeArchived} workView={workView} />

      <ProjectsList projects={games.filter(p=>workView==="all"||projectWorkTab(p.status,!!p.archivedAt)===workView)} emptyMessage={EMPTY_STATES.noGames} sortMode={sortMode} canManageProjects={canManageProjects} />

      <OpsShowDetails summary="Show as table" className="mt-6">
        <ProjectsTable projects={games.filter(p=>workView==="all"||projectWorkTab(p.status,!!p.archivedAt)===workView)} emptyMessage={EMPTY_STATES.noGames} sortMode={sortMode} />
      </OpsShowDetails>

      {overhead.length > 0 ? (
        <details className="hq-disclosure mt-10"><summary>🧰 Internal costs</summary><div className="hq-disclosure-body">


          <ProjectsList projects={overhead} emptyMessage="No internal cost buckets." sortMode={sortMode} canManageProjects={canManageProjects} />
        </div></details>
      ) : null}

    </>
  );
}

export default async function AdminProjectsPage({ searchParams }: PageProps) {
  const sp = (await searchParams) ?? {};
  const workView=parseProjectWorkTab(sp.work);
  const studioFilter = typeof sp.studio === "string" ? sp.studio.trim().toLowerCase() : "";
  const includeArchived = sp.includeArchived === "1";
  const sortMode = normalizeProjectSortMode(typeof sp.sort === "string" ? sp.sort : undefined);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <Suspense fallback={<AdminSectionSkeleton rows={10} />}>
        <ProjectsPageContent studioFilter={studioFilter} includeArchived={includeArchived} sortMode={sortMode} workView={workView} />
      </Suspense>
    </div>
  );
}

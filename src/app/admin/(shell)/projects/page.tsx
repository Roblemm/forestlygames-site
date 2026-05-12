import Link from "next/link";

import { createProjectAction } from "@/app/admin/actions";
import { AdminHelpModal } from "@/components/admin/AdminHelpModal";
import { ColumnHint } from "@/components/admin/ColumnHint";
import { GameProjectStatusPill, ProjectPill, projectRowToneClass, projectStatusSortKey } from "@/components/admin/ProjectPill";
import { StudioBadge } from "@/components/admin/StudioBadge";
import { getProjectsWithStudios, getStudios, toNumber } from "@/lib/budget/queries";
import { formatUsd } from "@/lib/format-money";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Projects",
};

const PROJECTS_HELP = `USD and Robux budgets are the numbers stored on each project. Spent and “due soon” come from the latest totals on the dashboard. Hover dotted column headers for short definitions. Overhead projects sit in their own table so they stay out of the main game list.`;

type PageProps = { searchParams?: Promise<{ studio?: string }> };

function robuxCell(robux: number | null) {
  if (robux == null || robux <= 0) return "—";
  return (
    <span className="tabular-nums">
      <span className="font-medium text-emerald-400">R$</span>
      <span className="text-zinc-200">{new Intl.NumberFormat("en-US").format(Math.round(robux))}</span>
    </span>
  );
}

function ProjectsTable({
  projects,
  emptyMessage,
}: {
  projects: Awaited<ReturnType<typeof getProjectsWithStudios>>;
  emptyMessage: string;
}) {
  if (projects.length === 0) {
    return <p className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">{emptyMessage}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-700/50 bg-zinc-900/30 shadow-inner shadow-black/20">
      <table className="min-w-[900px] text-left text-sm">
        <thead className="border-b border-zinc-700/50 bg-zinc-900/80 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          <tr>
            <th className="px-3 py-3 align-bottom">
              <ColumnHint helpKey="studio">Studio</ColumnHint>
            </th>
            <th className="px-3 py-3 align-bottom">
              <ColumnHint helpKey="projectName">Project</ColumnHint>
            </th>
            <th className="px-3 py-3 align-bottom">
              <ColumnHint helpKey="status">Status</ColumnHint>
            </th>
            <th className="px-3 py-3 align-bottom text-right">
              <ColumnHint helpKey="projectBudgetUsd">USD budget</ColumnHint>
            </th>
            <th className="px-3 py-3 align-bottom text-right">
              <ColumnHint helpKey="robuxBudget">Robux budget</ColumnHint>
            </th>
            <th className="px-3 py-3 align-bottom text-right">
              <ColumnHint helpKey="dashboardSpent">Paid</ColumnHint>
            </th>
            <th className="px-3 py-3 align-bottom text-right">
              <ColumnHint helpKey="dashboardLiab30">Due 30d</ColumnHint>
            </th>
            <th className="px-3 py-3 align-bottom text-right">
              Open
            </th>
            <th className="px-3 py-3 align-bottom text-right">
              <ColumnHint helpKey="adminTableActions">Actions</ColumnHint>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/80">
          {[...projects]
            .sort((a, b) => {
              const d = projectStatusSortKey(a.status) - projectStatusSortKey(b.status);
              return d !== 0 ? d : a.name.localeCompare(b.name);
            })
            .map((p) => {
            const robux = p.robuxBudgetAlloc != null ? toNumber(p.robuxBudgetAlloc) : null;
            const plan = p.projectBudgetAmount != null ? formatUsd(toNumber(p.projectBudgetAmount)) : "—";
            const paid = formatUsd(p.livePaidUsd);
            const due = formatUsd(p.liveDueNext30Usd);
            const open = formatUsd(p.liveOpenObligationsUsd);
            const hover = [
              p.studioName,
              `Status: ${p.status}`,
              `USD budget: ${plan}`,
              robux != null && robux > 0 ? `Robux budget: R$${new Intl.NumberFormat("en-US").format(Math.round(robux))}` : null,
              `Paid: ${paid}`,
              `30d due: ${due}`,
              `Open obligations: ${open}`,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <tr key={p.id} className={`hover:bg-zinc-800/30 ${projectRowToneClass(p.status)}`}>
                <td className="px-3 py-3">
                  <StudioBadge slug={p.studioSlug} name={p.studioName} href={`/admin/projects?studio=${encodeURIComponent(p.studioSlug)}`} />
                </td>
                <td className="px-3 py-3">
                  <ProjectPill projectId={p.id} name={p.name} href={`/admin/projects/${p.id}`} title={hover} />
                </td>
                <td className="px-3 py-3">
                  <GameProjectStatusPill status={p.status} />
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-emerald-200/90">
                  {p.projectBudgetAmount != null ? formatUsd(toNumber(p.projectBudgetAmount)) : "—"}
                </td>
                <td className="px-3 py-3 text-right text-sm">{robuxCell(robux)}</td>
                <td className="px-3 py-3 text-right tabular-nums text-zinc-300">
                  {paid}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-zinc-300">
                  {due}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-zinc-300">
                  {open}
                </td>
                <td className="px-3 py-3 text-right">
                  <div className="flex flex-col items-end gap-1.5 sm:flex-row sm:justify-end sm:gap-2">
                    <Link
                      href={`/admin/commitments?project=${encodeURIComponent(p.id)}`}
                      prefetch={false}
                      className="inline-flex rounded-md border border-zinc-600 bg-zinc-900/80 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800"
                    >
                      Commitments
                    </Link>
                    <Link
                      href={`/admin/projects/${p.id}`}
                      prefetch={false}
                      className="inline-flex rounded-md border border-emerald-700/55 bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:border-emerald-500/70 hover:bg-emerald-900/45"
                    >
                      Details
                    </Link>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdminProjectsPage({ searchParams }: PageProps) {
  const sp = (await searchParams) ?? {};
  const studioFilter = typeof sp.studio === "string" ? sp.studio.trim().toLowerCase() : "";

  const [projects, studios] = await Promise.all([getProjectsWithStudios(), getStudios()]);

  const filtered = studioFilter ? projects.filter((p) => p.studioSlug.toLowerCase() === studioFilter) : projects;
  const games = filtered.filter((p) => !p.isOverhead);
  const overhead = filtered.filter((p) => p.isOverhead);

  return (
    <div className="space-y-10">
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">Projects</h2>
          <AdminHelpModal title="Projects" body={PROJECTS_HELP} />
        </div>
        {studioFilter ? (
          <p className="mb-3 text-sm text-zinc-500">
            Filtered by studio <span className="font-medium text-zinc-300">{studioFilter}</span>.{" "}
            <Link href="/admin/projects" className="text-emerald-400 hover:text-emerald-300">
              Clear filter
            </Link>
          </p>
        ) : null}
        <ProjectsTable projects={games} emptyMessage="No game projects in this view." />
      </section>

      {overhead.length > 0 ? (
        <section>
          <h3 className="mb-2 text-base font-semibold text-white">Overhead</h3>
          <p className="mb-3 text-sm text-zinc-500">Internal studio costs (separate from game titles).</p>
          <ProjectsTable projects={overhead} emptyMessage="No overhead rows." />
        </section>
      ) : null}

      <details className="group rounded-xl border border-zinc-800 bg-zinc-950/30">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-zinc-300 marker:hidden [&::-webkit-details-marker]:hidden">
          <span className="text-zinc-500 group-open:hidden">+ </span>
          <span className="hidden text-zinc-500 group-open:inline">− </span>
          New project
        </summary>
        <div className="border-t border-zinc-800 px-4 pb-4 pt-2">
          <form action={createProjectAction} className="mt-2 grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="projectName">Name</ColumnHint>
              <input required name="name" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="studio">Owning studio</ColumnHint>
              <select required name="owningStudioId" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100">
                {studios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <input type="hidden" name="fundingSourceId" value="" />
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="status">Status</ColumnHint>
              <select name="status" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100">
                <option value="Active">Active</option>
                <option value="Released">Released</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="projectBudgetUsd">USD budget</ColumnHint>
              <input name="projectBudgetAmount" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="studioCapReserve">Studio cap reserve (USD)</ColumnHint>
              <input name="studioCapReserve" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
              <input type="checkbox" name="countsAgainstStudioCap" defaultChecked className="rounded border-zinc-600" />
              Counts against studio cap (PartnerStudio)
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
              <ColumnHint helpKey="budgetRule">Budget rule</ColumnHint>
              <select name="budgetRule" className="max-w-xs rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100">
                <option value="normal">Normal</option>
                <option value="paid_only">Paid only</option>
              </select>
            </label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500">
                Create project
              </button>
            </div>
          </form>
        </div>
      </details>
    </div>
  );
}

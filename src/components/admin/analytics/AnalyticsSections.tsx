import Link from "next/link";

import { GameProjectStatusPill, ProjectPill } from "@/components/admin/ProjectPill";
import {
  getCachedMonthlySpendByProject,
  getCachedReleaseTimeline,
  getCachedUnreleasedActiveSpans,
} from "@/lib/admin/cached/analytics";
import { formatAdminDate } from "@/lib/format-admin";
import { formatUsd } from "@/lib/format-money";
import { projectStatusSortKey } from "@/lib/ops/project-status";

import {
  MonthlySpendChart,
  ReleaseTimelineChart,
  UnreleasedActiveSpanChart,
} from "./LazyAnalyticsCharts";

export async function ReleaseTimelineSection({ year }: { year: number }) {
  const data = await getCachedReleaseTimeline(year);

  const scheduledProjects = data.projects
    .filter((p) => p.actualReleaseDate || p.targetDeadline)
    .sort((a, b) => {
      const aDate = a.actualReleaseDate ?? a.targetDeadline ?? "";
      const bDate = b.actualReleaseDate ?? b.targetDeadline ?? "";
      return aDate.localeCompare(bDate);
    });

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-white">Release timeline ({year})</h2>
        <details className="mt-2 text-xs text-zinc-400"><summary>Chart key</summary><p>Green bars are actual releases; purple bars are planned target deadlines for unreleased projects.</p></details>
      </div>
      <ReleaseTimelineChart monthly={data.monthly} />
      {scheduledProjects.length > 0 ? (
        <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-800">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2">Project</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Started</th>
                <th className="px-3 py-2">Target</th>
                <th className="px-3 py-2">Released</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {scheduledProjects.map((p) => (
                <tr key={p.id} className="hover:bg-zinc-900/50">
                  <td className="px-3 py-2.5">
                    <ProjectPill projectId={p.id} name={p.name} href={`/admin/projects/${p.id}`} />
                  </td>
                  <td className="px-3 py-2.5">
                    <GameProjectStatusPill status={p.status} />
                  </td>
                  <td className="px-3 py-2.5 text-zinc-400">{formatAdminDate(p.startDate)}</td>
                  <td className="px-3 py-2.5 text-zinc-300">{formatAdminDate(p.targetDeadline)}</td>
                  <td className="px-3 py-2.5 text-emerald-300/90">{formatAdminDate(p.actualReleaseDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

export async function MonthlySpendSection({ year }: { year: number }) {
  const data = await getCachedMonthlySpendByProject(year);

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-white">Monthly spending ({year})</h2>
        <details className="mt-2 text-xs text-zinc-400"><summary>What counts?</summary><p>Recorded payments by project, stacked per month. Overhead projects are excluded.</p></details>
      </div>
      <MonthlySpendChart data={data} />
      {data.series.length > 0 ? (
        <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-800">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2">Project</th>
                <th className="px-3 py-2 text-right">Year total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {data.series.map((s) => (
                <tr key={s.projectId} className="hover:bg-zinc-900/50">
                  <td className="px-3 py-2.5">
                    <ProjectPill
                      projectId={s.projectId}
                      name={s.projectName}
                      href={`/admin/projects/${s.projectId}?tab=payments`}
                    />
                  </td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums text-zinc-200">
                    {formatUsd(s.yearTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-4 text-sm text-zinc-500">
          <Link href="/admin/payments" className="text-emerald-400/90 hover:text-emerald-300">
            Record payments
          </Link>{" "}
          to populate this chart.
        </p>
      )}
    </section>
  );
}

export async function UnreleasedActiveSpanSection() {
  const projects = await getCachedUnreleasedActiveSpans();

  const sorted = [...projects].sort((a, b) => {
    const statusDiff = projectStatusSortKey(a.status) - projectStatusSortKey(b.status);
    if (statusDiff !== 0) return statusDiff;
    return b.activeDays - a.activeDays;
  });

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-white">Active time (unreleased)</h2>
        <details className="mt-2 text-xs text-zinc-400"><summary>Calculation</summary><p>Days since project start date, or creation date when start is not set. Excludes released and cancelled
          projects.</p></details>
      </div>
      <UnreleasedActiveSpanChart projects={projects} />
      {sorted.length > 0 ? (
        <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-800">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2">Project</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Started</th>
                <th className="px-3 py-2 text-right">Days active</th>
                <th className="px-3 py-2">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {sorted.map((p) => (
                <tr key={p.id} className="hover:bg-zinc-900/50">
                  <td className="px-3 py-2.5">
                    <ProjectPill projectId={p.id} name={p.name} href={`/admin/projects/${p.id}`} />
                  </td>
                  <td className="px-3 py-2.5">
                    <GameProjectStatusPill status={p.status} />
                  </td>
                  <td className="px-3 py-2.5 text-zinc-400">{formatAdminDate(p.startDate)}</td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums text-emerald-300/90">
                    {p.activeDays}
                  </td>
                  <td className="px-3 py-2.5 text-zinc-300">{formatAdminDate(p.targetDeadline)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

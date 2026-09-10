import Link from "next/link";
import { GameProjectStatusPill, ProjectPill, projectRowToneClass, projectStatusSortKey } from "./ProjectPill";
import { StudioBadge } from "./StudioBadge";
import { ColumnHint } from "./ColumnHint";
import { OpsShowDetails } from "./ops-ui/OpsShowDetails";
import { formatAdminDate } from "@/lib/format-admin";
import { formatUsd } from "@/lib/format-money";
import { parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";
import { COLUMN_LABELS, SECTION_TITLES } from "@/lib/ops/ui-copy";
import type { DueObligation, ProjectPressure, getStudioProjectGrid } from "@/lib/budget/queries/overview";

export function OverviewDueSoonView({dueSoon}: {dueSoon: DueObligation[]}) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-white">Overdue and upcoming payments</h2>
      <div className="overflow-x-auto rounded-xl border border-zinc-800">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2">Project</th>
              <th className="px-3 py-2">Person / slot</th>
              <th className="px-3 py-2">Remaining</th>
              <th className="px-3 py-2">Due</th>
              <th className="px-3 py-2">Agreement</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {dueSoon.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-zinc-500">
                  No overdue or upcoming approved payments in the next 14 days.
                </td>
              </tr>
            ) : (
              dueSoon.map((row) => {
                const person = parseCommitmentPersonSlot(row.personLabel);
                return (
                  <tr key={row.id} className="hover:bg-zinc-900/50">
                    <td className="px-3 py-2">
                      <ProjectPill projectId={row.projectId} name={row.projectName} href={`/admin/projects/${row.projectId}`} />
                    </td>
                    <td className="px-3 py-2">
                      <Link href={`/admin/commitments?project=${encodeURIComponent(row.projectId)}`} className="font-medium text-zinc-200 hover:text-emerald-300">
                        {person.displayPrimary}
                      </Link>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{formatUsd(row.amountRemaining)}</td>
                    <td className="px-3 py-2 text-zinc-400">{formatAdminDate(row.dueDate)}</td>
                    <td className="px-3 py-2">
                      {row.publicCode ?? "—"}
                      {row.agreementNeedsReview ? <span className="ml-2 text-amber-400">needs review</span> : null}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function OverviewAgreementsView({needsReview}: {needsReview: Array<{id:string;projectId:string;projectName:string;personLabel:string}>}) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-white">{SECTION_TITLES.agreementsNeedReview}</h2>
      <div className="overflow-x-auto rounded-xl border border-zinc-800">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2">Project</th>
              <th className="px-3 py-2">Person / slot</th>
              <th className="px-3 py-2">{COLUMN_LABELS.agreement}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {needsReview.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-3 py-6 text-center text-zinc-500">
                  All agreements look good.
                </td>
              </tr>
            ) : (
              needsReview.map((row) => {
                const person = parseCommitmentPersonSlot(row.personLabel);
                return (
                  <tr key={row.id} className="hover:bg-zinc-900/50">
                    <td className="px-3 py-2">
                      <ProjectPill projectId={row.projectId} name={row.projectName} href={`/admin/projects/${row.projectId}`} />
                    </td>
                    <td className="px-3 py-2">
                      <Link href={`/admin/commitments?project=${encodeURIComponent(row.projectId)}`} className="font-medium text-zinc-200 hover:text-emerald-300">
                        {person.displayPrimary}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-amber-300/90">Needs review</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function OverviewBudgetPressureView({pressure, overheadPressure}: {pressure:ProjectPressure[];overheadPressure:ProjectPressure[]}) {
  return (
    <OpsShowDetails summary={`${SECTION_TITLES.budgetDetails} - game budgets`}>
      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">Per-game budgets</h2>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-2 align-bottom"><ColumnHint helpKey="studio">Studio</ColumnHint></th>
                <th className="px-3 py-2 align-bottom"><ColumnHint helpKey="projectName">Project</ColumnHint></th>
                <th className="px-3 py-2 align-bottom"><ColumnHint helpKey="status">Status</ColumnHint></th>
                <th className="px-3 py-2 align-bottom"><ColumnHint helpKey="targetDeadline">Due date</ColumnHint></th>
                <th className="px-3 py-2 align-bottom text-right"><ColumnHint helpKey="projectBudgetUsd">USD budget</ColumnHint></th>
                <th className="px-3 py-2 align-bottom text-right"><ColumnHint helpKey="robuxBudget">Robux budget</ColumnHint></th>
                <th className="px-3 py-2 align-bottom text-right"><ColumnHint helpKey="budgetPressurePaid">Paid</ColumnHint></th>
                <th className="px-3 py-2 align-bottom text-right"><ColumnHint helpKey="budgetPressureOpenLines">Agreed + planned</ColumnHint></th>
                <th className="px-3 py-2 align-bottom text-right"><ColumnHint helpKey="budgetPressureRemaining">Remaining</ColumnHint></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {[...pressure]
                .sort((a, b) => {
                  const statusDiff = projectStatusSortKey(a.status) - projectStatusSortKey(b.status);
                  if (statusDiff !== 0) return statusDiff;
                  return a.remaining - b.remaining || a.name.localeCompare(b.name);
                })
                .map((row) => {
                  const rb = row.robuxBudgetNative;
                  const remainingCls =
                    row.remaining < 0 ? "text-amber-400" : row.remaining > 0 ? "text-emerald-300/90" : "text-zinc-400";
                  return (
                    <tr key={row.id} className={`hover:bg-zinc-900/50 ${projectRowToneClass(row.status)}`}>
                      <td className="px-3 py-2">
                        <StudioBadge slug={row.studioSlug} name={row.studioName} href={`/admin/projects?studio=${encodeURIComponent(row.studioSlug)}`} />
                      </td>
                      <td className="px-3 py-2 max-w-[12rem] truncate">
                        <ProjectPill projectId={row.id} name={row.name} href={`/admin/projects/${row.id}`} />
                      </td>
                      <td className="px-3 py-2"><GameProjectStatusPill status={row.status} /></td>
                      <td className="px-3 py-2 whitespace-nowrap text-zinc-400">
                        {row.targetDeadline ? formatAdminDate(row.targetDeadline) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatUsd(row.budget)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-sm">
                        {rb > 0 ? (
                          <span><span className="text-emerald-400">R$</span>{new Intl.NumberFormat("en-US").format(Math.round(rb))}</span>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatUsd(row.paid)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatUsd(row.detailedUsedReserved)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums font-medium ${remainingCls}`}>{row.remaining < 0 ? `${formatUsd(-row.remaining)} over` : formatUsd(row.remaining)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      {overheadPressure.length > 0 ? (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-white">Overhead</h2>
          <p className="mb-2 text-sm text-zinc-500">Internal costs, kept separate from the game list above.</p>
          <div className="overflow-x-auto rounded-xl border border-zinc-800">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-3 py-2">Studio</th>
                  <th className="px-3 py-2">Bucket</th>
                  <th className="px-3 py-2"><ColumnHint helpKey="targetDeadline">Due date</ColumnHint></th>
                  <th className="px-3 py-2 text-right">USD budget</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Agreed + planned</th>
                  <th className="px-3 py-2 text-right">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {overheadPressure.map((row) => {
                  const remainingCls =
                    row.remaining < 0 ? "text-amber-400" : row.remaining > 0 ? "text-emerald-300/90" : "text-zinc-400";
                  return (
                    <tr key={row.id} className="hover:bg-zinc-900/50">
                      <td className="px-3 py-2">
                        <StudioBadge slug={row.studioSlug} name={row.studioName} href={`/admin/projects?studio=${encodeURIComponent(row.studioSlug)}`} />
                      </td>
                      <td className="px-3 py-2 max-w-[12rem] truncate">
                        <ProjectPill projectId={row.id} name={row.name} href={`/admin/projects/${row.id}`} />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-zinc-400">
                        {row.targetDeadline ? formatAdminDate(row.targetDeadline) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatUsd(row.budget)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatUsd(row.paid)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatUsd(row.detailedUsedReserved)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums font-medium ${remainingCls}`}>{row.remaining < 0 ? `${formatUsd(-row.remaining)} over` : formatUsd(row.remaining)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </OpsShowDetails>
  );
}

export function OverviewGmgGridView({gmgGrid}: {gmgGrid: Awaited<ReturnType<typeof getStudioProjectGrid>>}) {
  return (
    <OpsShowDetails summary="Show PartnerStudio game breakdown">
    <section>
      <h2 className="mb-3 text-lg font-semibold text-white">PartnerStudio games breakdown</h2>
      <div className="overflow-x-auto rounded-xl border border-zinc-800">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-zinc-900/80 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2">Project</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Budget</th>
              <th className="px-3 py-2">Paid</th>
              <th className="px-3 py-2">Agreed + planned unpaid</th>
              <th className="px-3 py-2">Legacy reserve</th>
              <th className="px-3 py-2">Rule</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {[...gmgGrid]
              .sort((a, b) => {
                const statusDiff = projectStatusSortKey(a.status) - projectStatusSortKey(b.status);
                return statusDiff !== 0 ? statusDiff : a.projectName.localeCompare(b.projectName);
              })
              .map((row) => (
                <tr key={row.id} className={`hover:bg-zinc-900/50 ${projectRowToneClass(row.status)}`}>
                  <td className="px-3 py-2 max-w-[14rem] truncate">
                    <ProjectPill projectId={row.id} name={row.projectName} href={`/admin/projects/${row.id}`} />
                  </td>
                  <td className="px-3 py-2"><GameProjectStatusPill status={row.status} /></td>
                  <td className="px-3 py-2 tabular-nums">{formatUsd(row.budget)}</td>
                  <td className="px-3 py-2 tabular-nums">{formatUsd(row.paid)}</td>
                  <td className="px-3 py-2 tabular-nums">{formatUsd(row.detailed)}</td>
                  <td className="px-3 py-2 tabular-nums">{formatUsd(row.capReserve)}</td>
                  <td className="px-3 py-2 text-zinc-400">{row.budgetRule}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
    </OpsShowDetails>
  );
}

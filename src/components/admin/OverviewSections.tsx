import Link from "next/link";

import { GmgCapModal } from "@/components/admin/GmgCapModal";
import { GmgKpiVisualBoard } from "@/components/admin/GmgKpiVisualBoard";
import {
  GameProjectStatusPill,
  ProjectPill,
  projectRowToneClass,
  projectStatusSortKey,
} from "@/components/admin/ProjectPill";
import { StudioBadge } from "@/components/admin/StudioBadge";
import { ColumnHint } from "@/components/admin/ColumnHint";
import {
  getCachedAgreementNeedsReview,
  getCachedDueSoon,
  getCachedGmgKpis,
  getCachedOverheadBudgetPressure,
  getCachedProjectBudgetPressure,
  getCachedStudioProjectGrid,
} from "@/lib/admin/cached/overview";
import { formatAdminDate } from "@/lib/format-admin";
import { formatUsd } from "@/lib/format-money";
import { OpsShowDetails } from "@/components/admin/ops-ui/OpsShowDetails";
import { parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";
import { COLUMN_LABELS, SECTION_TITLES } from "@/lib/ops/ui-copy";

export async function OverviewGmgSection() {
  const gmg = await getCachedGmgKpis();
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-lg font-semibold text-white">Moonlit Studio</h2>
        {gmg ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-zinc-400">
              Cap: <span className="font-medium tabular-nums text-zinc-200">{formatUsd(gmg.cap)}</span>
            </p>
            <GmgCapModal defaultCap={gmg.cap.toFixed(2)} />
          </div>
        ) : null}
      </div>
      {gmg ? (
        <GmgKpiVisualBoard
          cap={gmg.cap}
          coffeePaidSoFar={gmg.coffeePaidSoFar}
          budgetedGamesUsd={gmg.budgetedGamesUsd}
          unallocatedToGames={gmg.unallocatedToGames}
          leftAfterCoffeePayouts={gmg.leftAfterCoffeePayouts}
          leftAfterProjectBudgets={gmg.leftAfterProjectBudgets}
          leftAfterDetailedCommitments={gmg.leftAfterDetailedCommitments}
          paidAllSourcesSoFar={gmg.paidAllSourcesSoFar}
          coffeePaidSourceConfigured={gmg.coffeePaidSourceConfigured}
        />
      ) : (
        <p className="text-sm text-zinc-400">
          PartnerStudio budget totals will appear here after the studio cap is configured.
        </p>
      )}
    </section>
  );
}

export async function OverviewDueSoonSection() {
  const dueSoon = await getCachedDueSoon(14);
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold text-white">{SECTION_TITLES.dueSoon14}</h2>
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
                  Nothing due in the next 14 days.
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

export async function OverviewAgreementsSection() {
  const needsReview = await getCachedAgreementNeedsReview();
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

export async function OverviewBudgetPressureSection() {
  const [pressure, overheadPressure] = await Promise.all([
    getCachedProjectBudgetPressure(),
    getCachedOverheadBudgetPressure(),
  ]);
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
                <th className="px-3 py-2 align-bottom text-right"><ColumnHint helpKey="budgetPressureOpenLines">{COLUMN_LABELS.stillOwe}</ColumnHint></th>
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
                      <td className={`px-3 py-2 text-right tabular-nums font-medium ${remainingCls}`}>{formatUsd(row.remaining)}</td>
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
                  <th className="px-3 py-2 text-right">{COLUMN_LABELS.stillOwe}</th>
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
                      <td className={`px-3 py-2 text-right tabular-nums font-medium ${remainingCls}`}>{formatUsd(row.remaining)}</td>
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

export async function OverviewGmgGridSection() {
  const gmgGrid = await getCachedStudioProjectGrid();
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
              <th className="px-3 py-2">Detailed</th>
              <th className="px-3 py-2">Cap reserve</th>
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

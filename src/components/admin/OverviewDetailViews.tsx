import Link from "next/link";
import { ProjectPill } from "./ProjectPill";
import {FinanceBudgetTable} from "./FinanceBudgetTable";
import {FinanceWholeBudgetFlow} from "./FinanceWholeBudgetFlow";
import type {FlowBreakdown} from "@/lib/budget/flow-breakdown";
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

export function OverviewBudgetPressureView({pressure,overheadPressure}:{pressure:ProjectPressure[];overheadPressure:ProjectPressure[]}){
 return <details className="finance-budget-subsection"><summary>Per-game budgets · all studios</summary><div className="finance-budget-section"><FinanceBudgetTable rows={pressure.map(row=>({...row,unpaidPlanned:row.detailedUsedReserved}))} showStudio caption="Per-game budgets across all studios"/>{overheadPressure.length>0&&<><h3>Overhead</h3><FinanceBudgetTable rows={overheadPressure.map(row=>({...row,unpaidPlanned:row.detailedUsedReserved}))} showStudio showAds={false} caption="Overhead budgets and commitments"/></>}</div></details>;
}

export function OverviewGmgGridView({gmgGrid,funded=null,breakdown}:{gmgGrid:Awaited<ReturnType<typeof getStudioProjectGrid>>;funded?:number|null;breakdown?:FlowBreakdown}){
 return <details className="finance-budget-subsection" id="gmg-whole-budget"><summary>PartnerStudio budget</summary><div className="finance-budget-section"><FinanceWholeBudgetFlow funded={funded} breakdown={breakdown}/><details className="finance-budget-subsection"><summary>Game budgets</summary><div className="finance-budget-section"><FinanceBudgetTable rows={gmgGrid.map(row=>({...row,name:row.projectName,unpaidPlanned:row.detailed}))} caption="Moonlit Studio project budgets"/></div></details></div></details>;
}

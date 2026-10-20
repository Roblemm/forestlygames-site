import { GmgFundingPanel } from "./GmgFundingPanel";
import { getGmgFunding } from "@/lib/budget/funding";
import { GmgKpiVisualBoard } from "./GmgKpiVisualBoard";
import { OverviewDueSoonView, OverviewAgreementsView, OverviewBudgetPressureView, OverviewGmgGridView } from "./OverviewDetailViews";
import { getCachedGmgKpis, getCachedDueSoon, getCachedAgreementNeedsReview, getCachedProjectBudgetPressure, getCachedOverheadBudgetPressure, getCachedStudioProjectGrid } from "@/lib/admin/cached/overview";
import { formatUsd } from "@/lib/format-money";

export async function OverviewGmgSection() {
  const [gmg, funding] = await Promise.all([getCachedGmgKpis(), getGmgFunding()]);
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <h2 className="text-lg font-semibold text-white">Moonlit Studio</h2>
        {gmg ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-zinc-400">
              {funding.fundingReceivedTotal === null ? "Historical limit" : "Funded budget"}: <span className="font-medium tabular-nums text-zinc-200">{formatUsd(gmg.cap)}</span>
            </p>
          </div>
        ) : null}
      </div>
      <GmgFundingPanel funding={funding}/>
      {gmg ? (
        <GmgKpiVisualBoard
          remainingGameReservations={gmg.remainingGameReservations}
          approvedUnpaid={gmg.approvedUnpaid}
          plannedUnpaid={gmg.plannedUnpaid}
          excessPayments={gmg.excessPayments}
          overpaid={gmg.overpaid}
          categories={gmg.categories}
          cap={gmg.cap}
          fundingReceivedVerified={funding.fundingReceivedTotal !== null}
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
  return <OverviewDueSoonView dueSoon={await getCachedDueSoon(14,true)} />;
}
export async function OverviewAgreementsSection() {
  return <OverviewAgreementsView needsReview={await getCachedAgreementNeedsReview()} />;
}
export async function OverviewBudgetPressureSection() {
  const [pressure,overheadPressure] = await Promise.all([getCachedProjectBudgetPressure(),getCachedOverheadBudgetPressure()]);
  return <OverviewBudgetPressureView pressure={pressure} overheadPressure={overheadPressure} />;
}
export async function OverviewGmgGridSection() {
  return <OverviewGmgGridView gmgGrid={await getCachedStudioProjectGrid()} />;
}

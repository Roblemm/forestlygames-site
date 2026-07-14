import {
  getCachedAgreementNeedsReview,
  getCachedDueSoon,
  getCachedHomeCommandStats,
} from "@/lib/admin/cached/overview";
import { OpsQuickActions } from "@/components/admin/ops-ui/OpsQuickActions";
import { OpsStatCard } from "@/components/admin/ops-ui/OpsStatCard";
import { HELP, PAGE_TITLES, QUICK_ACTIONS, SECTION_TITLES } from "@/lib/ops/ui-copy";
import { formatUsd } from "@/lib/format-money";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";

export async function HomeCommandCenter() {
  const [agreements, dueSoon, homeStats] = await Promise.all([
    getCachedAgreementNeedsReview(),
    getCachedDueSoon(14),
    getCachedHomeCommandStats(),
  ]);

  const agreementCount = agreements.length;
  const dueSoonCount = dueSoon.length;
  const attentionCount = agreementCount + dueSoon.filter((item) => {
    if (!item.dueDate) return false;
    return item.dueDate < new Date().toISOString().slice(0, 10);
  }).length;

  const attentionValue =
    attentionCount === 0
      ? "All clear"
      : `${attentionCount} item${attentionCount === 1 ? "" : "s"}`;

  return (
    <section className="space-y-6">
      <OpsPageHeader
        emoji={PAGE_TITLES.home.emoji}
        title={PAGE_TITLES.home.title}
        subtitle="Stay close to what needs action today, then jump straight into the right game, commitment, or payout."
        helpTitle={PAGE_TITLES.home.title}
        helpBody={HELP.home}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <OpsStatCard
          emoji="Watch"
          title={SECTION_TITLES.needsAttention}
          value={attentionValue}
          hint={agreementCount > 0 ? `${agreementCount} agreement${agreementCount === 1 ? "" : "s"} need review` : undefined}
          href={agreementCount > 0 ? "/admin/commitments" : undefined}
          accent={attentionCount > 0 ? "attention" : "success"}
        />
        <OpsStatCard
          emoji="Soon"
          title={SECTION_TITLES.dueSoon}
          value={String(dueSoonCount)}
          hint={dueSoonCount === 1 ? "1 payment or deadline" : `${dueSoonCount} in next 14 days`}
          href="/admin/commitments"
          accent="info"
        />
        <OpsStatCard
          emoji="Total"
          title={SECTION_TITLES.stillOwe}
          value={formatUsd(homeStats.stillOweTotalUsd)}
          hint={`${homeStats.stillOweLineCount} line${homeStats.stillOweLineCount === 1 ? "" : "s"}`}
          href="/admin/commitments"
          accent="attention"
        />
        <OpsStatCard
          emoji="Live"
          title={SECTION_TITLES.activeGames}
          value={String(homeStats.activeGameCount)}
          href="/admin/projects"
          accent="success"
        />
      </div>

      <OpsQuickActions
        actions={[
          { label: QUICK_ACTIONS.addGame, href: "/admin/projects#new-game", primary: true },
          { label: QUICK_ACTIONS.addPersonRole, href: "/admin/commitments" },
          { label: QUICK_ACTIONS.recordPayment, href: "/admin/payments" },
          { label: QUICK_ACTIONS.viewGmgBudget, href: "#gmg-budget" },
        ]}
      />
    </section>
  );
}

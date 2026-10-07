import { redirect } from "next/navigation";

import { PaymentsPanel } from "@/components/admin/LazyAdminPanels";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import type { PaymentHistorySerializable } from "@/components/admin/PaymentsPanel";
import { getCachedPaymentsHistory } from "@/lib/admin/cached/payments";
import { getCachedProjectDetailBundle } from "@/lib/admin/cached/project-detail";
import { getCachedLedgerAccounts } from "@/lib/admin/cached/reference";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { parsePaymentStatus } from "@/lib/budget/payment-status";
import { toIsoTimestamp } from "@/lib/format-admin";
import { HELP, PAGE_TITLES } from "@/lib/ops/ui-copy";

export const dynamic = "force-dynamic";

export const metadata = { title: "Payments" };

type PageProps = { searchParams?: Promise<{ project?: string }> };

export default async function AdminPaymentsPage({ searchParams }: PageProps) {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) {
    redirect("/admin/projects");
  }

  const sp = (await searchParams) ?? {};
  const projectFilter = sp.project?.trim() || null;

  const [rows, accounts, projectMeta] = await Promise.all([
    getCachedPaymentsHistory(500, projectFilter),
    getCachedLedgerAccounts(),
    projectFilter ? getCachedProjectDetailBundle(projectFilter).then((b) => b.projectData) : Promise.resolve(null),
  ]);
  const accountNames = accounts.map((a) => a.accountName);
  const serialized: PaymentHistorySerializable[] = rows.map((r) => ({
    id: r.id,
    amount: r.amount,
    currency: r.currency,
    paidAtIso: toIsoTimestamp(r.paidAt),
    method: r.method,
    reference: r.reference,
    notes: r.notes,
    commitmentId: r.commitmentId,
    personLabel: r.personLabel,
    projectId: r.projectId,
    projectName: r.projectName,
    status: parsePaymentStatus(r.status),
    studioSlug: r.studioSlug,
    studioName: r.studioName,
  }));

  return (
    <div className="space-y-4">
      <OpsPageHeader
        emoji={PAGE_TITLES.payments.emoji}
        title={PAGE_TITLES.payments.title}
        helpTitle={PAGE_TITLES.payments.title}
        helpBody={HELP.payments}
      />
      <PaymentsPanel
        rows={serialized}
        accountNames={accountNames}
        projectFilterId={projectFilter}
        projectFilterName={projectMeta?.project.name ?? null}
      />
    </div>
  );
}

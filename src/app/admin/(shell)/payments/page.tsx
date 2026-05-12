import { AdminHelpModal } from "@/components/admin/AdminHelpModal";
import { PaymentsPanel, type PaymentHistorySerializable } from "@/components/admin/PaymentsPanel";
import { getLedgerAccounts, getPaymentsHistory, getProjectById } from "@/lib/budget/queries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Payments" };

const PAYMENTS_HELP =
  "Each row is cash (or equivalent) applied to a commitment. Amounts are stored in USD. Newest first. Edit or delete a row to fix mistakes; commitment status updates automatically when totals no longer cover the line. Open from a commitment’s “Payments” link to filter by project.";

type PageProps = { searchParams?: Promise<{ project?: string }> };

export default async function AdminPaymentsPage({ searchParams }: PageProps) {
  const sp = (await searchParams) ?? {};
  const projectFilter = sp.project?.trim() || null;

  const [rows, accounts, projectMeta] = await Promise.all([
    getPaymentsHistory(500, projectFilter),
    getLedgerAccounts(),
    projectFilter ? getProjectById(projectFilter) : Promise.resolve(null),
  ]);
  const accountNames = accounts.map((a) => a.accountName);
  const serialized: PaymentHistorySerializable[] = rows.map((r) => ({
    id: r.id,
    amount: r.amount,
    paidAtIso: r.paidAt.toISOString(),
    method: r.method,
    reference: r.reference,
    notes: r.notes,
    commitmentId: r.commitmentId,
    personLabel: r.personLabel,
    projectId: r.projectId,
    projectName: r.projectName,
    studioSlug: r.studioSlug,
    studioName: r.studioName,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">Payments</h2>
        <AdminHelpModal title="About this page" body={PAYMENTS_HELP} />
      </div>
      <PaymentsPanel
        rows={serialized}
        accountNames={accountNames}
        projectFilterId={projectFilter}
        projectFilterName={projectMeta?.project.name ?? null}
      />
    </div>
  );
}

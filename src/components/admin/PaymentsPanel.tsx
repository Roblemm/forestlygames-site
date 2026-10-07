"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { deletePaymentAction } from "@/app/admin/actions/payments";
import { AdminModalPortal } from "@/components/admin/AdminModalPortal";
import { ColumnHint } from "@/components/admin/ColumnHint";
import { EditPaymentModal } from "@/components/admin/EditPaymentModal";
import { ProjectPill } from "@/components/admin/ProjectPill";
import { StudioBadge } from "@/components/admin/StudioBadge";
import { formatAdminDate, formatCommitmentPersonLabel, studioShorthandFromSlug } from "@/lib/format-admin";
import { formatNativeMoney, moneyToNumber } from "@/lib/format-money";
import type { PaymentStatus } from "@/lib/budget/payment-status";
import { COLUMN_LABELS, EMPTY_STATES, PAGE_TITLES } from "@/lib/ops/ui-copy";

export type PaymentHistorySerializable = {
  id: string;
  amount: string;
  currency: string;
  paidAtIso: string;
  method: string | null;
  reference: string | null;
  notes: string | null;
  commitmentId: string;
  personLabel: string;
  projectId: string;
  projectName: string;
  status: PaymentStatus;
  studioSlug: string;
  studioName: string;
};

export function PaymentsPanel({
  rows,
  accountNames,
  projectFilterId,
  projectFilterName,
}: {
  rows: PaymentHistorySerializable[];
  accountNames: string[];
  /** When set, rows are already scoped to this project; show a filter banner and clear link. */
  projectFilterId?: string | null;
  projectFilterName?: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<PaymentHistorySerializable | null>(null);
  const [deleting, setDeleting] = useState<PaymentHistorySerializable | null>(null);
  const [pendingDel, setPendingDel] = useState(false);

  const confirmDelete = useCallback(async () => {
    if (!deleting) return;
    setPendingDel(true);
    try {
      await deletePaymentAction(deleting.id);
      setDeleting(null);
      router.refresh();
    } finally {
      setPendingDel(false);
    }
  }, [deleting, router]);

  return (
    <>
      {projectFilterId ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
          <span>
            Filtered to project: <span className="font-medium text-zinc-200">{projectFilterName ?? projectFilterId}</span>
          </span>
          <Link href="/admin/payments" className="text-emerald-400 hover:text-emerald-300">
            Show all payments
          </Link>
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-zinc-700/50 bg-zinc-900/30 shadow-inner shadow-black/20">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-zinc-700/50 bg-zinc-900/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-3 py-3">Date</th>
              <th className="px-3 py-3">
                <ColumnHint helpKey="paymentAmount">Amount</ColumnHint>
              </th>
              <th className="px-3 py-3">Studio</th>
              <th className="px-3 py-3">{COLUMN_LABELS.game}</th>
              <th className="px-3 py-3">{COLUMN_LABELS.personCost}</th>
              <th className="px-3 py-3">
                <ColumnHint helpKey="paymentMethod">{COLUMN_LABELS.paidFrom}</ColumnHint>
              </th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/80">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-zinc-500">
                  {EMPTY_STATES.noPayments}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="hover:bg-zinc-800/30">
                  <td className="whitespace-nowrap px-3 py-2.5 text-zinc-300">{formatAdminDate(r.paidAtIso.slice(0, 10))}</td>
                  <td className="px-3 py-2.5 font-medium tabular-nums text-emerald-200/90">{formatNativeMoney(moneyToNumber(r.amount), r.currency)}</td>
                  <td className="px-3 py-2.5">
                    <StudioBadge
                      slug={r.studioSlug}
                      name={r.studioName}
                      abbrev={studioShorthandFromSlug(r.studioSlug)}
                      href={`/admin/projects?studio=${encodeURIComponent(r.studioSlug)}`}
                    />
                  </td>
                  <td className="max-w-[11rem] truncate px-3 py-2.5" title={r.projectName}>
                    <ProjectPill projectId={r.projectId} name={r.projectName} href={`/admin/projects/${r.projectId}`} />
                  </td>
                  <td className="max-w-56 truncate px-3 py-2.5 text-zinc-400" title={r.personLabel}>
                    {formatCommitmentPersonLabel(r.personLabel)}
                  </td>
                  <td className="max-w-40 truncate px-3 py-2.5 text-zinc-500" title={r.method ?? ""}>
                    {r.method ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 text-zinc-400" title={r.status}>
                    {r.status}
                  </td>
                  <td className="space-x-2 px-3 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setEditing(r)}
                      className="cursor-pointer rounded-md border border-emerald-800/50 bg-emerald-950/35 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:border-emerald-600/60 hover:bg-emerald-900/40"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(r)}
                      className="cursor-pointer rounded-md border border-zinc-600 bg-zinc-900/80 px-2.5 py-1 text-xs font-medium text-zinc-400 hover:border-rose-700/50 hover:bg-rose-950/30 hover:text-rose-300"
                    >
                      Delete
                    </button>
                    <Link
                      href={`/admin/commitments?project=${encodeURIComponent(r.projectId)}`}
                      className="inline-flex cursor-pointer rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/80 hover:bg-white/10"
                    >
                      {PAGE_TITLES.moneyOwed.title}
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing ? <EditPaymentModal row={editing} accountNames={accountNames} onClose={() => setEditing(null)} /> : null}

      {deleting ? (
        <AdminModalPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            role="presentation"
            onClick={() => setDeleting(null)}
          >
          <div
            role="dialog"
            aria-modal="true"
            className="max-w-sm rounded-xl border border-zinc-700 bg-zinc-950 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm text-zinc-300">
              Remove this payment ({formatNativeMoney(moneyToNumber(deleting.amount), deleting.currency)} on {formatAdminDate(deleting.paidAtIso.slice(0, 10))})?
            </p>
            <p className="mt-2 text-xs text-zinc-500">The money owed line may reopen if this payment closed it.</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={pendingDel}
                onClick={confirmDelete}
                className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {pendingDel ? "Deleting…" : "Delete"}
              </button>
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="cursor-pointer rounded-lg border border-zinc-600 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-900"
              >
                Cancel
              </button>
            </div>
          </div>
          </div>
        </AdminModalPortal>
      ) : null}
    </>
  );
}

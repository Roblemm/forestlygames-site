"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { updatePaymentAction } from "@/app/admin/actions/payments";
import { AdminModalPortal } from "@/components/admin/AdminModalPortal";
import { toMoneyInputString } from "@/lib/format-money";
import { FORM_LABELS } from "@/lib/ops/ui-copy";
import type { PaymentStatus } from "@/lib/budget/payment-status";

export type EditablePaymentRow = {
  id: string;
  amount: string;
  currency: string;
  paidAtIso: string;
  method: string | null;
  reference: string | null;
  notes: string | null;
  status: PaymentStatus;
};

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EditPaymentModal({
  row,
  accountNames,
  onClose,
}: {
  row: EditablePaymentRow;
  accountNames: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);


  const submit = useCallback(
    async (formData: FormData) => {
      if (pending) return;
      setError(null);
      setPending(true);
      try {
        await updatePaymentAction(row.id, formData);
        onClose();
        router.refresh();
      } catch (error) {
        setError(error instanceof Error ? error.message : "Could not save. Please try again.");
      } finally {
        setPending(false);
      }
    },
    [row.id, onClose, router, pending],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <AdminModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        role="presentation"
        onClick={onClose}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-pay-title"
        className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="edit-pay-title" className="text-lg font-semibold text-white">
            {FORM_LABELS.editPaymentTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            Close
          </button>
        </div>
        <form action={submit} className="grid gap-3">
          <input type="hidden" name="expected" value={JSON.stringify([row.amount,row.status,new Date(row.paidAtIso).toISOString(),row.method,row.reference,row.notes])} />
          {error && <p role="alert" className="rounded-lg border border-amber-600 p-3 text-sm text-amber-200">{error}</p>}
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            {FORM_LABELS.amount} ({row.currency})
            <input
              name="amount"
              required
              inputMode="decimal"
              defaultValue={toMoneyInputString(row.amount)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 tabular-nums text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            {FORM_LABELS.paidAt}
            <input
              name="paidAt"
              type="datetime-local"
              defaultValue={toDatetimeLocalValue(row.paidAtIso)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            {FORM_LABELS.paidFrom}
            <select name="method" defaultValue={row.method ?? ""} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100">
              <option value="">—</option>
              {accountNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            Status
            <select name="status" defaultValue={row.status ?? "Recorded"} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100">
              <option value="Recorded">Recorded</option>
              <option value="Pending">Pending</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            {FORM_LABELS.reference}
            <input name="reference" defaultValue={row.reference ?? ""} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            {FORM_LABELS.notesOptional}
            <input name="notes" defaultValue={row.notes ?? ""} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100" />
          </label>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {pending ? "Saving…" : FORM_LABELS.saveChanges}
            </button>
            <button type="button" onClick={onClose} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900">
              Cancel
            </button>
          </div>
        </form>
      </div>
      </div>
    </AdminModalPortal>
  );
}

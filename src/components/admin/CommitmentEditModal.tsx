"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { updateCommitmentAction } from "@/app/admin/actions/commitments";
import { AdminModalPortal } from "@/components/admin/AdminModalPortal";
import { ColumnHint } from "@/components/admin/ColumnHint";
import { CommitmentStatusPill } from "@/components/admin/CommitmentStatusPill";
import { formSignature } from "@/lib/admin-form-serialize";
import { commitmentStatusAllowsPay, parseCommitmentStatus } from "@/lib/budget/commitment-status";
import { COLUMN_LABELS, FORM_LABELS, QUICK_ACTIONS } from "@/lib/ops/ui-copy";
import { commitmentStatusOptionsForSelect } from "@/lib/ops/ui-display";
import { composeCommitmentPersonLabel, parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";
import { formatNativeMoney, moneyToNumber, toMoneyInputString } from "@/lib/format-money";
import { useCommitmentBudgetLineAuto } from "@/components/admin/useCommitmentBudgetLineAuto";

export type CommitmentEditTarget = {
  id: string;
  projectId: string;
  personLabel: string;
  amount: string | null;
  currency: string | null;
  dueDate: string | null;
  status: string;
  agreementNeedsReview: boolean;
  isLocked: boolean;
  notes: string | null;
  totalPaid: number;
};

export type CommitmentProjectOption = { id: string; name: string };

export function CommitmentEditModal({
  row,
  projectOptions,
  onClose,
  onOpenPay,
  canManageBudgetLocks = false,
}: {
  row: CommitmentEditTarget;
  projectOptions: CommitmentProjectOption[];
  onClose: () => void;
  onOpenPay?: (row: CommitmentEditTarget) => void;
  canManageBudgetLocks?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusInitial = parseCommitmentStatus(row.status);
  const tol = 0.005;
  const lineAmount = moneyToNumber(row.amount);
  const remaining = lineAmount - row.totalPaid;
  const canPay = onOpenPay != null && commitmentStatusAllowsPay(row.status) && remaining > tol;

  const parsedLabel = useMemo(() => parseCommitmentPersonSlot(row.personLabel), [row.personLabel]);

  const { defaultPerson, defaultRole } = useMemo(() => {
    const person = parsedLabel.kind === "person_slot" ? (parsedLabel.person ?? "") : "";
    const role =
      parsedLabel.kind === "person_slot"
        ? (parsedLabel.slot ?? "")
        : parsedLabel.kind === "open_role"
          ? (parsedLabel.slot ?? "")
          : parsedLabel.displayPrimary === "—" || parsedLabel.displayPrimary === "-"
            ? ""
            : parsedLabel.displayPrimary;
    return { defaultPerson: person, defaultRole: role };
  }, [parsedLabel]);

  const { budgetLineOnly, syncFromForm, setBudgetLineOnlyManual, resetForRow } = useCommitmentBudgetLineAuto({
    person: defaultPerson,
    role: defaultRole,
    isBudgetLine: parsedLabel.kind === "budget_line",
  });

  const formRef = useRef<HTMLFormElement>(null);
  const baselineRef = useRef("");

  useLayoutEffect(() => {
    const form = formRef.current;
    resetForRow(defaultPerson, defaultRole, parsedLabel.kind === "budget_line");
    if (!form) return;
    const b0 = parsedLabel.kind === "budget_line" ? "1" : "0";
    baselineRef.current = formSignature(form, `b:${b0}`);
    setDirty(false);
    setError(null);
  }, [row.id, parsedLabel.kind, defaultPerson, defaultRole, resetForRow]);

  const requestClose = useCallback(() => {
    if (pending) return;
    if (dirty && !window.confirm(FORM_LABELS.discardChanges)) return;
    onClose();
  }, [dirty, pending, onClose]);

  const handleSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      const role = String(fd.get("roleSlot") ?? "").trim();
      if (!role) {
        setError("Role / line is required.");
        return;
      }
      const person = String(fd.get("personName") ?? "").trim();
      fd.delete("personName");
      fd.delete("roleSlot");
      try {
        fd.set(
          "personLabel",
          composeCommitmentPersonLabel({
            person,
            roleOrSlot: role,
            budgetLineOnly,
          }),
        );
      } catch {
        setError("Could not build person label from those fields.");
        return;
      }
      setPending(true);
      setError(null);
      try {
        await updateCommitmentAction(row.id, row.projectId, fd);
        setDirty(false);
        onClose();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Save failed");
      } finally {
        setPending(false);
      }
    },
    [row.id, row.projectId, budgetLineOnly, onClose, router],
  );

  const handleOpenPay = useCallback(() => {
    if (!onOpenPay || pending) return;
    if (dirty && !window.confirm("Discard unsaved changes and open Pay?")) return;
    onOpenPay(row);
  }, [dirty, pending, onOpenPay, row]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  const handleFormChange = useCallback(() => {
    const form = formRef.current;
    if (!form) return;
    const budgetFlag = syncFromForm(form);
    requestAnimationFrame(() => {
      setDirty(formSignature(form, `b:${budgetFlag ? "1" : "0"}`) !== baselineRef.current);
    });
  }, [syncFromForm]);

  return (
    <AdminModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        role="presentation"
        onClick={requestClose}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="commitment-edit-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="commitment-edit-title" className="text-lg font-semibold text-white">
                {FORM_LABELS.editCommitmentTitle}
              </h2>
              {dirty ? (
                <span className="rounded-md border border-amber-600/50 bg-amber-950/45 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-100">
                  Unsaved
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={requestClose}
            className="shrink-0 rounded-lg border border-zinc-700 px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 disabled:opacity-50"
          >
            Close
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} onInput={handleFormChange} onChange={handleFormChange} className="grid gap-4">
          {projectOptions.length > 1 ? (
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              Project
              <select
                name="projectId"
                defaultValue={row.projectId}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              >
                {projectOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <input type="hidden" name="projectId" value={row.projectId} />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <ColumnHint helpKey="commitmentPerson">{FORM_LABELS.personOptional}</ColumnHint>
              <input
                name="personName"
                defaultValue={defaultPerson}
                disabled={budgetLineOnly}
                placeholder="Leave empty for open role"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              <span>{FORM_LABELS.whatIsThisFor}</span>
              <input
                name="roleSlot"
                required
                defaultValue={defaultRole}
                placeholder="e.g. Builder, Ads"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              />
            </label>
          </div>
          <label className="flex items-start gap-2.5 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={budgetLineOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setBudgetLineOnlyManual(next);
                requestAnimationFrame(() => {
                  const form = formRef.current;
                  if (!form) return;
                  setDirty(formSignature(form, `b:${next ? "1" : "0"}`) !== baselineRef.current);
                });
              }}
              className="mt-0.5 shrink-0 rounded border-zinc-600"
            />
            <span>{FORM_LABELS.budgetLineOnly}</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              {FORM_LABELS.amount}
              <input
                name="amount"
                required
                inputMode="decimal"
                defaultValue={toMoneyInputString(row.amount)}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 tabular-nums text-zinc-100"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-zinc-400">
              {FORM_LABELS.currency}
              <select name="currency" defaultValue={row.currency ?? "USD"} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100">
                <option value="USD">USD</option>
                <option value="ROBUX">ROBUX</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            {COLUMN_LABELS.due}
            <input name="dueDate" type="date" defaultValue={row.dueDate ?? ""} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            Status
            {statusInitial === "PAID" ? (
              <>
                <input type="hidden" name="status" value="PAID" />
                <div className="rounded-lg border border-emerald-800/50 bg-emerald-950/35 px-3 py-2">
                  <CommitmentStatusPill status="PAID" />
                </div>
              </>
            ) : (
              <select
                name="status"
                defaultValue={statusInitial}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
              >
                {commitmentStatusOptionsForSelect().map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            )}
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="hidden" name="agreementNeedsReview" value="off" />
            <input type="checkbox" name="agreementNeedsReview" defaultChecked={row.agreementNeedsReview} className="rounded border-zinc-600" />
            {FORM_LABELS.needsAgreement}
          </label>
          {canManageBudgetLocks ? (
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input type="hidden" name="isLocked" value="off" />
              <input type="checkbox" name="isLocked" defaultChecked={row.isLocked} className="rounded border-zinc-600" />
              Lock this commitment so only owners can edit it
            </label>
          ) : row.isLocked ? (
            <div className="rounded-lg border border-amber-700/50 bg-amber-950/35 px-3 py-2 text-sm text-amber-100">
              This commitment is locked. Only owners can edit it.
            </div>
          ) : null}
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            {FORM_LABELS.notesOptional}
            <textarea name="notes" rows={4} defaultValue={row.notes ?? ""} className="resize-y rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100" />
          </label>
          {canPay ? (
            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-800 pt-4">
              <button
                type="button"
                onClick={handleOpenPay}
                className="shrink-0 rounded-lg bg-emerald-700/90 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-600"
              >
                {QUICK_ACTIONS.recordPayment}
              </button>
              <p className="text-xs text-zinc-500">
                ~{formatNativeMoney(remaining, row.currency)} left. Save first if you changed the amount.
              </p>
            </div>
          ) : null}
          {error ? <p className="text-sm text-rose-300">{error}</p> : null}
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save changes"}
            </button>
            <button type="button" disabled={pending} onClick={requestClose} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900 disabled:opacity-50">
              Cancel
            </button>
          </div>
        </form>
      </div>
      </div>
    </AdminModalPortal>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { createCommitmentAction, deletePaymentAction, updateCommitmentStatusAction, updateProjectAction } from "@/app/admin/actions";
import { ColumnHint } from "@/components/admin/ColumnHint";
import { CommitmentAmountDisplay } from "@/components/admin/CommitmentAmountDisplay";
import { CommitmentBudgetLineBadge, CommitmentOpenRoleBadge } from "@/components/admin/CommitmentPersonSlotCell";
import { CommitmentOverdueNotice } from "@/components/admin/CommitmentOverdueNotice";
import { CommitmentStatusPill } from "@/components/admin/CommitmentStatusPill";
import { EditPaymentModal, type EditablePaymentRow } from "@/components/admin/EditPaymentModal";
import { RecordPaymentModal } from "@/components/admin/RecordPaymentModal";
import { StudioBadge } from "@/components/admin/StudioBadge";
import {
  COMMITMENT_STATUSES_WITHOUT_PAID,
  commitmentStatusAllowsPay,
  compareWorkspaceCommitmentRows,
  isCommitmentOverdue,
  parseCommitmentStatus,
} from "@/lib/budget/commitment-status";
import { COFFEE_PartnerStudio_FUND_LEDGER_NAME } from "@/lib/budget/coffee-gmg-fund";
import { composeCommitmentPersonLabel, parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";
import { formSignature } from "@/lib/admin-form-serialize";
import { formatAdminDate } from "@/lib/format-admin";
import { formatRobux, formatUsd, moneyToNumber } from "@/lib/format-money";

export type ProjectWorkspaceProject = {
  id: string;
  name: string;
  status: string;
  fundingSourceId: string | null;
  projectBudgetAmount: string | null;
  studioCapReserve: string | null;
  robuxBudgetAlloc: string | null;
  usdBudgetSheet: string | null;
  budgetsTotalUsdSheet: string | null;
  budgetSourceSheet: string | null;
  countsAgainstStudioCap: boolean;
  budgetRule: "normal" | "paid_only";
};

/** Live project summary calculated from current commitments and payment rows. */
export type ProjectOverviewUsd = {
  paidUsd: number;
  openObligationsUsd: number;
  overdueUsd: number;
  dueNext7Usd: number;
  dueNext30Usd: number;
  dueNext60Usd: number;
  nextDueDate: string | null;
  trackedTotalUsd: number;
};

export type WorkspaceCommitmentRow = {
  commitment: {
    id: string;
    personLabel: string;
    amount: string;
    currency: string;
    dueDate: string | null;
    status: string;
    agreementNeedsReview: boolean;
  };
  paid: number;
  payments: EditablePaymentRow[];
};

function projectBudgetEnvelope(project: ProjectWorkspaceProject): number {
  return Math.max(
    moneyToNumber(project.projectBudgetAmount),
    moneyToNumber(project.budgetsTotalUsdSheet),
    1e-9,
  );
}

function pctOf(value: number, total: number): string {
  if (!Number.isFinite(total) || total <= 0) return "0%";
  return `${Math.max(0, (value / total) * 100)}%`;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function currentProjectOverview(rows: WorkspaceCommitmentRow[]): ProjectOverviewUsd {
  const today = new Date().toISOString().slice(0, 10);
  const due7 = addDaysIso(7);
  const due30 = addDaysIso(30);
  const due60 = addDaysIso(60);
  let paidUsd = 0;
  let openObligationsUsd = 0;
  let overdueUsd = 0;
  let dueNext7Usd = 0;
  let dueNext30Usd = 0;
  let dueNext60Usd = 0;
  let nextDueDate: string | null = null;

  for (const row of rows) {
    const linePaid = row.payments.reduce((sum, p) => sum + moneyToNumber(p.amount), 0);
    paidUsd += linePaid;
    const status = parseCommitmentStatus(row.commitment.status);
    if (status !== "APPROVED" && status !== "PLANNED") continue;
    const remaining = Math.max(moneyToNumber(row.commitment.amount) - linePaid, 0);
    if (remaining <= 0.005) continue;
    openObligationsUsd += remaining;
    const dueDate = row.commitment.dueDate;
    if (!dueDate) continue;
    if (!nextDueDate || dueDate < nextDueDate) nextDueDate = dueDate;
    if (dueDate < today) overdueUsd += remaining;
    if (dueDate >= today && dueDate <= due7) dueNext7Usd += remaining;
    if (dueDate >= today && dueDate <= due30) dueNext30Usd += remaining;
    if (dueDate >= today && dueDate <= due60) dueNext60Usd += remaining;
  }

  return {
    paidUsd,
    openObligationsUsd,
    overdueUsd,
    dueNext7Usd,
    dueNext30Usd,
    dueNext60Usd,
    nextDueDate,
    trackedTotalUsd: paidUsd + openObligationsUsd,
  };
}

function BudgetOverviewPanel({
  project,
  overview,
}: {
  project: ProjectWorkspaceProject;
  overview: ProjectOverviewUsd;
}) {
  const robuxN = moneyToNumber(project.robuxBudgetAlloc);
  const budget = projectBudgetEnvelope(project);
  const barTotal = Math.max(budget, overview.trackedTotalUsd, 1e-9);
  const unallocated = Math.max(budget - overview.paidUsd - overview.openObligationsUsd, 0);
  const overBudget = Math.max(overview.trackedTotalUsd - budget, 0);

  const stat = (label: string, value: string, tone = "text-white") => (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );

  return (
    <div className="mb-6 rounded-xl border border-zinc-700/70 bg-zinc-950/45 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-300/80">Project overview</p>
          <h2 className="mt-1 text-xl font-semibold text-white">Budget and obligations</h2>
          <p className="mt-1 max-w-2xl text-sm text-zinc-500">
            Live from current commitments and payment rows. Cancelled commitments are excluded from open and due totals.
          </p>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Next due</p>
          <p className="mt-1 text-sm font-medium text-zinc-200">{overview.nextDueDate ? formatAdminDate(overview.nextDueDate) : "None open"}</p>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <div className="space-y-4">
          <div className="grid gap-4 border-b border-zinc-800 pb-4 sm:grid-cols-3">
            {stat("USD budget", project.projectBudgetAmount != null ? formatUsd(moneyToNumber(project.projectBudgetAmount)) : "-")}
            {stat("Robux budget", project.robuxBudgetAlloc != null && robuxN > 0 ? formatRobux(robuxN) : "-")}
            {stat("Planned total", project.budgetsTotalUsdSheet != null ? formatUsd(moneyToNumber(project.budgetsTotalUsdSheet)) : "-")}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium text-zinc-300">Budget allocation</span>
              <span className="tabular-nums text-zinc-500">
                {formatUsd(overview.trackedTotalUsd)} / {formatUsd(budget)}
              </span>
            </div>
            <div
              className="mt-2 flex h-5 overflow-hidden rounded-full bg-zinc-800 ring-1 ring-zinc-700/80"
              title={`Paid ${formatUsd(overview.paidUsd)} | Open ${formatUsd(overview.openObligationsUsd)} | Unallocated ${formatUsd(unallocated)}`}
            >
              <div className="h-full bg-emerald-500" style={{ width: pctOf(overview.paidUsd, barTotal) }} />
              <div className="h-full bg-violet-500" style={{ width: pctOf(overview.openObligationsUsd, barTotal) }} />
              <div className="h-full bg-slate-600" style={{ width: pctOf(unallocated, barTotal) }} />
              {overBudget > 0 ? <div className="h-full bg-amber-500" style={{ width: pctOf(overBudget, barTotal) }} /> : null}
            </div>
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
              <span className="flex items-center gap-2 text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> Paid {formatUsd(overview.paidUsd)}
              </span>
              <span className="flex items-center gap-2 text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-violet-500" /> Committed {formatUsd(overview.openObligationsUsd)}
              </span>
              <span className="flex items-center gap-2 text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-slate-500" /> Unallocated {formatUsd(unallocated)}
              </span>
              {overBudget > 0 ? (
                <span className="flex items-center gap-2 text-amber-200">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Over {formatUsd(overBudget)}
                </span>
              ) : null}
            </div>
            {overBudget > 0 ? (
              <p className="mt-2 rounded-md border border-amber-700/50 bg-amber-950/30 px-2 py-1 text-xs text-amber-100">
                Paid plus open commitments exceed the budget by {formatUsd(overBudget)}.
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid content-start gap-3 sm:grid-cols-3 lg:grid-cols-1">
          {stat("Due next 7 days", formatUsd(overview.dueNext7Usd), overview.dueNext7Usd > 0 ? "text-amber-200" : "text-white")}
          {stat("Due next 30 days", formatUsd(overview.dueNext30Usd), overview.dueNext30Usd > 0 ? "text-amber-200" : "text-white")}
          {stat("Overdue open", formatUsd(overview.overdueUsd), overview.overdueUsd > 0 ? "text-rose-300" : "text-white")}
        </div>
      </div>
    </div>
  );
}

function accentFromId(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue} 35% 42%)`;
}

function EditProjectModal({
  project,
  onClose,
}: {
  project: ProjectWorkspaceProject;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [dirty, setDirty] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const baselineRef = useRef("");

  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    baselineRef.current = formSignature(form, "");
    setDirty(false);
  }, []);

  const recomputeDirty = useCallback(() => {
    const form = formRef.current;
    if (!form) return;
    setDirty(formSignature(form, "") !== baselineRef.current);
  }, []);

  const submit = useCallback(
    async (formData: FormData) => {
      setPending(true);
      try {
        await updateProjectAction(project.id, formData);
        setDirty(false);
        onClose();
        router.refresh();
      } finally {
        setPending(false);
      }
    },
    [project.id, onClose, router],
  );

  const requestClose = useCallback(() => {
    if (pending) return;
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    onClose();
  }, [dirty, pending, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]" role="presentation" onClick={requestClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-white">Edit project</h2>
            {dirty ? (
              <span className="rounded-md border border-amber-600/50 bg-amber-950/45 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-100">
                Unsaved
              </span>
            ) : null}
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={requestClose}
            className="rounded-lg border border-zinc-700 px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-900 disabled:opacity-50"
          >
            Close
          </button>
        </div>
        <form ref={formRef} action={submit} onInput={recomputeDirty} onChange={recomputeDirty} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="fundingSourceId" value={project.fundingSourceId ?? ""} />
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="projectName">Name</ColumnHint>
            <input required name="name" defaultValue={project.name} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="status">Status</ColumnHint>
            <select name="status" defaultValue={project.status} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
              <option value="Active">Active</option>
              <option value="Released">Released</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="projectBudgetUsd">USD budget</ColumnHint>
            <input name="projectBudgetAmount" defaultValue={project.projectBudgetAmount ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="studioCapReserve">Studio cap reserve</ColumnHint>
            <input name="studioCapReserve" defaultValue={project.studioCapReserve ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="robuxBudget">Robux budget</ColumnHint>
            <input name="robuxBudgetAlloc" defaultValue={project.robuxBudgetAlloc ?? ""} placeholder="e.g. 179000" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="usdBudgetSheet">Game plan (USD)</ColumnHint>
            <input name="usdBudgetSheet" defaultValue={project.usdBudgetSheet ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="budgetsTotalUsdSheet">Planned total (USD)</ColumnHint>
            <input name="budgetsTotalUsdSheet" defaultValue={project.budgetsTotalUsdSheet ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <details className="sm:col-span-2 rounded-lg border border-zinc-800 bg-zinc-900/40">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm text-zinc-400 hover:bg-zinc-800/60">Advanced</summary>
            <div className="border-t border-zinc-800 p-3">
              <label className="flex flex-col gap-1 text-sm text-zinc-400">
                <ColumnHint helpKey="budgetSourceSheet">Internal label (optional)</ColumnHint>
                <input name="budgetSourceSheet" defaultValue={project.budgetSourceSheet ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
              </label>
            </div>
          </details>
          <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
            <input type="checkbox" name="countsAgainstStudioCap" defaultChecked={project.countsAgainstStudioCap} className="rounded border-zinc-600" />
            Counts against studio cap
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
            <ColumnHint helpKey="budgetRule">Budget rule</ColumnHint>
            <select name="budgetRule" defaultValue={project.budgetRule} className="max-w-xs rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
              <option value="normal">Normal</option>
              <option value="paid_only">Paid only</option>
            </select>
          </label>
          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
              {pending ? "Saving…" : "Save project"}
            </button>
            <button type="button" disabled={pending} onClick={requestClose} className="rounded border border-zinc-600 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900 disabled:opacity-50">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddCommitmentModal({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [budgetLineOnly, setBudgetLineOnly] = useState(false);
  const [dirty, setDirty] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const baselineRef = useRef("");

  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    baselineRef.current = formSignature(form, "b:0");
    setDirty(false);
  }, []);

  const recomputeDirty = useCallback(() => {
    const form = formRef.current;
    if (!form) return;
    setDirty(formSignature(form, `b:${budgetLineOnly ? "1" : "0"}`) !== baselineRef.current);
  }, [budgetLineOnly]);

  const requestClose = useCallback(() => {
    if (pending) return;
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    onClose();
  }, [dirty, pending, onClose]);

  const handleSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      const role = String(fd.get("roleSlot") ?? "").trim();
      if (!role) return;
      const person = String(fd.get("personName") ?? "").trim();
      fd.delete("personName");
      fd.delete("roleSlot");
      try {
        fd.set("personLabel", composeCommitmentPersonLabel({ person, roleOrSlot: role, budgetLineOnly }));
      } catch {
        return;
      }
      setPending(true);
      try {
        await createCommitmentAction(projectId, fd);
        setDirty(false);
        onClose();
        router.refresh();
      } finally {
        setPending(false);
      }
    },
    [projectId, budgetLineOnly, onClose, router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]" role="presentation" onClick={requestClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-white">New commitment</h2>
            {dirty ? (
              <span className="rounded-md border border-amber-600/50 bg-amber-950/45 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-100">
                Unsaved
              </span>
            ) : null}
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={requestClose}
            className="rounded-lg border border-zinc-700 px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-900 disabled:opacity-50"
          >
            Close
          </button>
        </div>
        <form ref={formRef} onSubmit={handleSubmit} onInput={recomputeDirty} onChange={recomputeDirty} className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentPerson">Person (optional)</ColumnHint>
            <input
              name="personName"
              disabled={budgetLineOnly}
              placeholder="e.g. yMoon — leave empty for open role"
              className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <span>Role · slot · budget line (required)</span>
            <input required name="roleSlot" placeholder="e.g. Builder, Ads" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
            <input
              type="checkbox"
              checked={budgetLineOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setBudgetLineOnly(next);
                requestAnimationFrame(() => {
                  const form = formRef.current;
                  if (!form) return;
                  setDirty(formSignature(form, `b:${next ? "1" : "0"}`) !== baselineRef.current);
                });
              }}
              className="shrink-0 rounded border-zinc-600"
            />
            <span>Budget line only</span>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentAmount">Amount (USD equivalent)</ColumnHint>
            <input required name="amount" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentCurrency">Currency</ColumnHint>
            <select name="currency" defaultValue="USD" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
              <option value="USD">USD</option>
              <option value="ROBUX">ROBUX</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentDue">Due date</ColumnHint>
            <input name="dueDate" type="date" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentStatus">Status</ColumnHint>
            <select name="status" defaultValue="APPROVED" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
              {COMMITMENT_STATUSES_WITHOUT_PAID.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentCode">Internal ref (optional)</ColumnHint>
            <input name="publicCode" placeholder="auto if empty" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
            <input type="checkbox" name="agreementNeedsReview" className="rounded border-zinc-600" />
            <ColumnHint helpKey="agreementReview">Agreement needs review</ColumnHint>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
            <ColumnHint helpKey="commitmentNotes">Notes</ColumnHint>
            <textarea name="notes" rows={2} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
              {pending ? "Adding…" : "Add commitment"}
            </button>
            <button type="button" disabled={pending} onClick={requestClose} className="rounded border border-zinc-600 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900 disabled:opacity-50">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function commitmentRowTone(status: string): string {
  const s = status.toUpperCase();
  if (s === "CANCELLED") return "opacity-60 saturate-50";
  if (s === "PAID") return "opacity-[0.88] saturate-75 bg-emerald-950/20 ring-1 ring-inset ring-emerald-900/35";
  return "";
}

export function ProjectWorkspace({
  projectId,
  studioSlug,
  studioName,
  isOverhead,
  robuxToUsd,
  accountNames,
  project,
  commitmentRows,
}: {
  projectId: string;
  studioSlug: string;
  studioName: string;
  isOverhead: boolean;
  robuxToUsd: number;
  accountNames: string[];
  project: ProjectWorkspaceProject;
  commitmentRows: WorkspaceCommitmentRow[];
}) {
  const [editProject, setEditProject] = useState(false);
  const [addCommitment, setAddCommitment] = useState(false);
  const [payTarget, setPayTarget] = useState<WorkspaceCommitmentRow | null>(null);
  const [editingPayment, setEditingPayment] = useState<EditablePaymentRow | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<EditablePaymentRow | null>(null);
  const [pendingDelPay, setPendingDelPay] = useState(false);
  const router = useRouter();

  const defaultPayMethod = useMemo(() => {
    if (studioSlug === "gmg" && accountNames.includes(COFFEE_PartnerStudio_FUND_LEDGER_NAME)) {
      return COFFEE_PartnerStudio_FUND_LEDGER_NAME;
    }
    return undefined;
  }, [studioSlug, accountNames]);

  const sortedCommitmentRows = useMemo(
    () => [...commitmentRows].sort(compareWorkspaceCommitmentRows),
    [commitmentRows],
  );
  const overview = useMemo(() => currentProjectOverview(commitmentRows), [commitmentRows]);

  const confirmDeletePayment = useCallback(async () => {
    if (!deletingPayment) return;
    setPendingDelPay(true);
    try {
      await deletePaymentAction(deletingPayment.id);
      setDeletingPayment(null);
      router.refresh();
    } finally {
      setPendingDelPay(false);
    }
  }, [deletingPayment, router]);

  return (
    <div className="space-y-6">
      {isOverhead ? (
        <div className="rounded-lg border border-amber-700/40 bg-amber-950/25 px-4 py-3 text-sm text-amber-100/90">
          Internal overhead bucket. Commitments still live here; this line is kept out of the main game budget table on the dashboard.
        </div>
      ) : null}

      <section className="rounded-xl border border-zinc-700/50 bg-zinc-900/35 p-5 shadow-inner shadow-black/20">
        {!isOverhead ? <BudgetOverviewPanel project={project} overview={overview} /> : null}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StudioBadge slug={studioSlug} name={studioName} href={`/admin/projects?studio=${encodeURIComponent(studioSlug)}`} />
              <span className="rounded-md border border-zinc-600 px-2 py-0.5 text-xs text-zinc-400">{project.status}</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">{project.name}</h1>
            <div className="flex flex-wrap gap-3 text-sm">
              <Link href={`/admin/commitments?project=${encodeURIComponent(projectId)}`} className="text-emerald-400 hover:text-emerald-300">
                Commitments (filtered)
              </Link>
              <Link href="/admin/payments" className="text-emerald-400 hover:text-emerald-300">
                All payments
              </Link>
              <Link href="/admin/commitments" className="text-zinc-500 hover:text-zinc-300">
                Full commitments grid
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEditProject(true)}
              className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
            >
              Edit project
            </button>
            <button
              type="button"
              onClick={() => setAddCommitment(true)}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500"
            >
              Add commitment
            </button>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold text-white">Commitments &amp; payments</h2>
        <p className="mb-4 max-w-3xl text-sm text-zinc-500">Edit payments in the table below. Unpaid lines sort first; overdue shows a warning. PAID updates when payments cover the full amount.</p>
        <div className="space-y-4">
          {sortedCommitmentRows.map(({ commitment: c, payments: pays, paid }) => {
            const remaining = moneyToNumber(c.amount) - paid;
            const parsed = parseCommitmentPersonSlot(c.personLabel);
            const borderColor = accentFromId(c.id);
            const st = parseCommitmentStatus(c.status);
            const tol = 0.005;
            const fullyCovered = remaining <= tol;
            const payDisabled =
              st === "CANCELLED" || fullyCovered || !commitmentStatusAllowsPay(st);
            const overdue = isCommitmentOverdue(c.dueDate, c.status);
            return (
              <div
                key={c.id}
                className={`rounded-xl border border-zinc-800 bg-zinc-950/40 p-4 pl-5 ${commitmentRowTone(c.status)}`}
                style={{ borderLeftWidth: 4, borderLeftColor: borderColor }}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-white">{parsed.displayPrimary}</p>
                      {parsed.kind === "open_role" ? <CommitmentOpenRoleBadge /> : null}
                      {parsed.kind === "budget_line" ? <CommitmentBudgetLineBadge /> : null}
                      <CommitmentStatusPill status={c.status} />
                    </div>
                    <p className="mt-1 text-sm text-zinc-400">
                      <CommitmentAmountDisplay
                        amountUsdEquivalent={moneyToNumber(c.amount)}
                        currency={c.currency}
                        robuxToUsd={robuxToUsd}
                      />
                      <span className="text-zinc-500"> · </span>
                      paid {formatUsd(paid)}
                      <span className="text-zinc-500"> · </span>
                      remaining <span className="tabular-nums text-emerald-300/90">{formatUsd(remaining)}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span>
                        Due {formatAdminDate(c.dueDate)}
                        {c.agreementNeedsReview ? " · agreement flagged" : ""}
                      </span>
                      {overdue ? <CommitmentOverdueNotice /> : null}
                    </div>
                  </div>
                  <div className="flex w-full min-w-[12rem] shrink-0 flex-col items-stretch gap-2 sm:w-auto sm:max-w-md sm:flex-row sm:flex-wrap sm:items-start sm:justify-end">
                    {st === "PAID" ? (
                      <div className="flex min-w-0 max-w-full flex-col gap-1 sm:max-w-[14rem] sm:text-right">
                        <select
                          disabled
                          defaultValue="PAID"
                          aria-label="Commitment status (locked while PAID)"
                          className="cursor-not-allowed rounded border border-emerald-800/50 bg-emerald-950/40 px-2 py-1 text-sm text-emerald-100/90"
                        >
                          <option value="PAID">PAID</option>
                        </select>
                        <p className="text-[11px] leading-snug text-zinc-500">
                          Set by payments covering this line. Use{" "}
                          <Link href={`/admin/commitments?project=${encodeURIComponent(projectId)}`} className="text-emerald-500 hover:underline">
                            commitments
                          </Link>{" "}
                          to change status, or adjust payments here.
                        </p>
                      </div>
                    ) : (
                      <form action={updateCommitmentStatusAction.bind(null, c.id, projectId)} className="flex flex-wrap items-center gap-2 text-sm">
                        <select name="status" defaultValue={st} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-100">
                          {COMMITMENT_STATUSES_WITHOUT_PAID.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="rounded border border-zinc-600 px-2 py-1 text-zinc-300 hover:bg-zinc-800">
                          Update status
                        </button>
                      </form>
                    )}
                    <button
                      type="button"
                      disabled={payDisabled}
                      title={
                        st === "CANCELLED"
                          ? "Cancelled commitments cannot be paid."
                          : fullyCovered
                            ? "This line is already fully covered by recorded payments."
                            : !commitmentStatusAllowsPay(st)
                              ? "Change status to APPROVED before recording a payment."
                              : "Record a payout"
                      }
                      onClick={() => setPayTarget({ commitment: c, payments: pays, paid })}
                      className="shrink-0 self-start rounded-lg bg-emerald-700/80 px-3 py-1 text-sm font-medium text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-emerald-700/80 sm:self-center"
                    >
                      Pay
                    </button>
                  </div>
                </div>
                {pays.length > 0 ? (
                  <div className="mt-3 border-t border-zinc-800 pt-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Payments on this commitment</p>
                    <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
                      <table className="w-full min-w-[520px] text-left text-sm">
                        <thead className="bg-zinc-900/80 text-[10px] uppercase tracking-wider text-zinc-500">
                          <tr>
                            <th className="px-2 py-2">Date</th>
                            <th className="px-2 py-2 text-right">Amount</th>
                            <th className="px-2 py-2">Paid from</th>
                            <th className="px-2 py-2">Ref.</th>
                            <th className="px-2 py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/80">
                          {pays.map((p) => (
                            <tr key={p.id} className="text-zinc-300">
                              <td className="whitespace-nowrap px-2 py-2">{formatAdminDate(p.paidAtIso.slice(0, 10))}</td>
                              <td className="px-2 py-2 text-right font-medium tabular-nums text-emerald-200/90">{formatUsd(moneyToNumber(p.amount))}</td>
                              <td className="max-w-[10rem] truncate px-2 py-2 text-zinc-400" title={p.method ?? ""}>
                                {p.method ?? "—"}
                              </td>
                              <td className="max-w-[8rem] truncate px-2 py-2 text-xs text-zinc-500" title={p.reference ?? ""}>
                                {p.reference?.trim() ? p.reference : "—"}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => setEditingPayment(p)}
                                  className="cursor-pointer rounded border border-emerald-800/50 bg-emerald-950/30 px-2 py-0.5 text-xs font-medium text-emerald-300 hover:bg-emerald-900/40"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingPayment(p)}
                                  className="ml-2 cursor-pointer rounded border border-zinc-600 bg-zinc-900/80 px-2 py-0.5 text-xs text-zinc-400 hover:border-rose-700/50 hover:text-rose-300"
                                >
                                  Delete
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 border-t border-zinc-800 pt-3 text-xs text-zinc-600">No payments recorded yet — use Pay to add one.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {editProject ? <EditProjectModal key={project.id} project={project} onClose={() => setEditProject(false)} /> : null}
      {addCommitment ? <AddCommitmentModal key={projectId} projectId={projectId} onClose={() => setAddCommitment(false)} /> : null}
      {payTarget ? (
        <RecordPaymentModal
          open
          onClose={() => setPayTarget(null)}
          commitmentId={payTarget.commitment.id}
          projectId={projectId}
          defaultAmount={Math.max(0, moneyToNumber(payTarget.commitment.amount) - payTarget.paid)}
          accountNames={accountNames}
          defaultMethod={defaultPayMethod}
        />
      ) : null}
      {editingPayment ? (
        <EditPaymentModal row={editingPayment} accountNames={accountNames} onClose={() => setEditingPayment(null)} />
      ) : null}
      {deletingPayment ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="presentation"
          onClick={() => setDeletingPayment(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="max-w-sm rounded-xl border border-zinc-700 bg-zinc-950 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm text-zinc-300">
              Delete this payment ({formatUsd(moneyToNumber(deletingPayment.amount))} on{" "}
              {formatAdminDate(deletingPayment.paidAtIso.slice(0, 10))})?
            </p>
            <p className="mt-2 text-xs text-zinc-500">Commitment status may reopen if this payment was keeping the line closed.</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={pendingDelPay}
                onClick={confirmDeletePayment}
                className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {pendingDelPay ? "Deleting…" : "Delete"}
              </button>
              <button
                type="button"
                onClick={() => setDeletingPayment(null)}
                className="cursor-pointer rounded-lg border border-zinc-600 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-900"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

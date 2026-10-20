"use client";
import {needsAgreementReview} from "@/lib/budget/agreement-review";

import { amountToUsd } from "@/lib/budget/currency";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { createCommitmentAction, deleteCommitmentAction } from "@/app/admin/actions/commitments";
import { deletePaymentAction } from "@/app/admin/actions/payments";
import {
  archiveProjectAction,
  deleteProjectAction,
  unarchiveProjectAction,
  updateProjectAction,
  updateProjectNotesAction,
} from "@/app/admin/actions/projects";
import { ColumnHint } from "@/components/admin/ColumnHint";
import { CommitmentAmountDisplay } from "@/components/admin/CommitmentAmountDisplay";
import { CommitmentBudgetLineBadge, CommitmentOpenRoleBadge } from "@/components/admin/CommitmentPersonSlotCell";
import { CommitmentEditModal, type CommitmentEditTarget, type CommitmentProjectOption } from "@/components/admin/CommitmentEditModal";
import { AdminModalPortal } from "@/components/admin/AdminModalPortal";
import { CommitmentOverdueNotice } from "@/components/admin/CommitmentOverdueNotice";
import { CommitmentStatusPill } from "@/components/admin/CommitmentStatusPill";
import { EditPaymentModal, type EditablePaymentRow } from "@/components/admin/EditPaymentModal";
import { ProjectOpsFields } from "@/components/admin/ProjectOpsFields";
import { RecordPaymentModal } from "@/components/admin/RecordPaymentModal";
import { StudioBadge } from "@/components/admin/StudioBadge";
import { ProjectAdvertisingCosts } from "@/components/admin/ProjectAdvertisingCosts";
import type { AdvertisingGameCost, AdvertisingGameFinancials } from "@/lib/budget/advertising";
import {
  commitmentStatusAllowsPay,
  compareWorkspaceCommitmentRows,
  isCommitmentOverdue,
  parseCommitmentStatus,
} from "@/lib/budget/commitment-status";
import { COFFEE_PartnerStudio_FUND_LEDGER_NAME } from "@/lib/budget/coffee-gmg-fund";
import { composeCommitmentPersonLabel, parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";
import { useCommitmentBudgetLineAuto } from "@/components/admin/useCommitmentBudgetLineAuto";
import { formSignature } from "@/lib/admin-form-serialize";
import { formatAdminDate } from "@/lib/format-admin";
import { formatNativeMoney, formatRobux, formatUsd, moneyToNumber } from "@/lib/format-money";
import { OpsNextActionPanel } from "@/components/admin/ops-ui/OpsNextActionPanel";
import { OpsShowDetails } from "@/components/admin/ops-ui/OpsShowDetails";
import { PROJECT_TABS, parseProjectTab, type ProjectTab } from "@/lib/ops/project-status";
import { buildProjectNextActions } from "@/lib/ops/ui-display";
import {
  COLUMN_LABELS,
  EMPTY_STATES,
  FORM_LABELS,
  PROJECT_TAB_LABELS,
  QUICK_ACTIONS,
  SECTION_TITLES,
} from "@/lib/ops/ui-copy";
import { commitmentStatusOptionsForSelect, projectStatusLabel } from "@/lib/ops/ui-display";

export type ProjectStudioOption = { id: string; name: string; slug: string };

export type ProjectWorkspaceProject = {
  id: string;
  name: string;
  owningStudioId: string;
  status: string;
  fundingSourceId: string | null;
  fundingSourceName: string | null;
  projectBudgetAmount: string | null;
  studioCapReserve: string | null;
  robuxBudgetAlloc: string | null;
  usdBudgetSheet: string | null;
  budgetsTotalUsdSheet: string | null;
  budgetSourceSheet: string | null;
  countsAgainstStudioCap: boolean;
  budgetRule: "normal" | "paid_only";
  startDate: string | null;
  originalDeadline: string | null;
  targetDeadline: string | null;
  actualReleaseDate: string | null;
  projectLead: string | null;
  notes: string | null;
  archivedAt: string | null;
};

export type ProjectActivityEntry = {
  id: string;
  eventType: string;
  summary: string;
  actorLabel: string | null;
  createdAtIso: string;
};

/** Live project summary calculated from current commitments and payment rows. */
export type ProjectOverviewUsd = {
  paidUsd: number;
  openObligationsUsd: number;
  plannedUsd: number;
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
    isLocked: boolean;
    notes: string | null;
  };
  paid: number;
  payments: EditablePaymentRow[];
};

function workspaceRowToEditTarget(row: WorkspaceCommitmentRow, projectId: string): CommitmentEditTarget {
  const c = row.commitment;
  return {
    id: c.id,
    projectId,
    personLabel: c.personLabel,
    amount: c.amount,
    currency: c.currency,
    dueDate: c.dueDate,
    status: c.status,
    agreementNeedsReview: needsAgreementReview({...c,paid:row.paid}),
    isLocked: c.isLocked,
    notes: c.notes,
    totalPaid: row.paid,
  };
}

function projectBudgetEnvelope(project: ProjectWorkspaceProject): number {
  return Math.max(moneyToNumber(project.projectBudgetAmount), 1e-9);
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

function currentProjectOverview(rows: WorkspaceCommitmentRow[], robuxToUsd: number): ProjectOverviewUsd {
  const today = new Date().toISOString().slice(0, 10);
  const due7 = addDaysIso(7);
  const due30 = addDaysIso(30);
  const due60 = addDaysIso(60);
  let paidUsd = 0;
  let openObligationsUsd = 0;
  let plannedUsd = 0;
  let overdueUsd = 0;
  let dueNext7Usd = 0;
  let dueNext30Usd = 0;
  let dueNext60Usd = 0;
  let nextDueDate: string | null = null;

  for (const row of rows) {
    const linePaid = row.payments.reduce((sum, p) => sum + (p.status === "Recorded" ? moneyToNumber(p.amount) : 0), 0);
    paidUsd += amountToUsd(linePaid, row.commitment.currency, robuxToUsd);
    const status = parseCommitmentStatus(row.commitment.status);
    if (status !== "APPROVED" && status !== "PLANNED") continue;
    const remaining = amountToUsd(Math.max(moneyToNumber(row.commitment.amount) - linePaid, 0), row.commitment.currency, robuxToUsd);
    if (remaining <= 0) continue;
    openObligationsUsd += remaining;
    if(status === "PLANNED") { plannedUsd += remaining; continue; }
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
    plannedUsd,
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
  advertising,
}: {
  project: ProjectWorkspaceProject;
  overview: ProjectOverviewUsd;
  advertising?: AdvertisingGameFinancials;
}) {
  const robuxN = moneyToNumber(project.robuxBudgetAlloc);
  const budget = projectBudgetEnvelope(project);
  const adPaid = advertising?.adPaidUsd ?? 0, adOpen = (advertising?.adApprovedUsd ?? 0) + (advertising?.adPlannedUsd ?? 0);
  const combinedPaid = overview.paidUsd + adPaid, combinedOpen = overview.openObligationsUsd + adOpen;
  const barTotal = Math.max(budget, combinedPaid + combinedOpen, 1e-9);
  const unallocated = Math.max(budget - combinedPaid - combinedOpen, 0);
  const overBudget = Math.max(combinedPaid + combinedOpen - budget, 0);

  const stat = (label: string, value: string, tone = "text-white") => (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{label}</p>
      <p className={`mt-1 text-lg font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );

  return (
    <div className="rounded-xl border border-zinc-700/70 bg-zinc-950/45 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-300/80">Money</p>
          <h2 className="mt-1 text-xl font-semibold text-white">Budget and payments</h2>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{FORM_LABELS.nextDueDate}</p>
          <p className="mt-1 text-sm font-medium text-zinc-200">{overview.nextDueDate ? formatAdminDate(overview.nextDueDate) : "None open"}</p>
        </div>
      </div>

      <div className="mt-5 space-y-4">
        <div className="grid gap-4 border-b border-zinc-800 pb-4 sm:grid-cols-2">
          {stat("Allocation (incl. tracked ads)", project.projectBudgetAmount != null ? formatUsd(moneyToNumber(project.projectBudgetAmount)) : "—")}
          {stat("Robux budget", project.robuxBudgetAlloc != null && robuxN > 0 ? formatRobux(robuxN) : "—")}
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          {stat("Game work paid", formatUsd(overview.paidUsd), "text-emerald-200")}
          {stat("Ad cost", formatUsd(adPaid), "text-rose-300")}
          {stat("Untracked ad cost", formatUsd(advertising?.adUntrackedUsd ?? 0), "text-rose-300")}
          {stat("Agreed unpaid (incl. ads)", formatUsd(overview.openObligationsUsd - overview.plannedUsd + (advertising?.adApprovedUsd ?? 0)))}
          {stat("Planned (incl. ads)", formatUsd(overview.plannedUsd + (advertising?.adPlannedUsd ?? 0)))}
          {stat(overBudget > 0 ? "Over budget" : "Unassigned allocation", formatUsd(overBudget > 0 ? overBudget : unallocated), overBudget > 0 ? "text-amber-200" : "text-white")}
        </div>
<details className="text-xs text-zinc-400"><summary>Ads & calculation notes</summary>        <p className="text-xs leading-5 text-zinc-500">Tracked ad expenses retain this game’s allocation usage after moving to Advertising. Untracked ad cost is report-only with unknown funding and does not reduce allocation.</p>
        <p className="text-xs leading-5 text-zinc-500">Comparison metadata: Account Default USD delivery report {formatUsd(advertising?.adReportedUsd ?? 0)}; attributed recorded native USD payments {formatUsd(advertising?.adRecordedNativeUsd ?? 0)}. The positive difference is unverified, not an unpaid bill. Cash top-ups and delivered spend can cover different periods.</p></details>
        <OpsShowDetails summary={`Show ${SECTION_TITLES.budgetDetails.toLowerCase()}`}>
          <div className="space-y-4 pt-2">
            <div>
              <div className="flex h-5 overflow-hidden rounded-full bg-zinc-800 ring-1 ring-zinc-700/80">
                <div className="h-full bg-emerald-500" style={{ width: pctOf(overview.paidUsd, barTotal) }} />
                <div className="h-full bg-rose-500" style={{ width: pctOf(adPaid, barTotal) }} />
                <div className="h-full bg-violet-500" style={{ width: pctOf(combinedOpen, barTotal) }} />
                <div className="h-full bg-slate-600" style={{ width: pctOf(unallocated, barTotal) }} />
                {overBudget > 0 ? <div className="h-full bg-amber-500" style={{ width: pctOf(overBudget, barTotal) }} /> : null}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {stat("Due next 7 days", formatUsd(overview.dueNext7Usd), overview.dueNext7Usd > 0 ? "text-amber-200" : "text-white")}
              {stat("Due next 30 days", formatUsd(overview.dueNext30Usd), overview.dueNext30Usd > 0 ? "text-amber-200" : "text-white")}
              {stat("Overdue", formatUsd(overview.overdueUsd), overview.overdueUsd > 0 ? "text-rose-300" : "text-white")}
            </div>
          </div>
        </OpsShowDetails>
      </div>
    </div>
  );
}

function OpsSummaryPanel({ project, overview }: { project: ProjectWorkspaceProject; overview: ProjectOverviewUsd }) {
  const field = (label: string, value: string) => (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">{label}</p>
      <p className="mt-1 text-sm text-zinc-200">{value}</p>
    </div>
  );

  return (
    <div className="rounded-xl border border-zinc-700/50 bg-zinc-900/35 p-5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-300/80">Operations</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {field("Status", projectStatusLabel(project.status))}
        {field("Project lead", project.projectLead?.trim() || "—")}
        {field("Start date", project.startDate ? formatAdminDate(project.startDate) : "—")}
        {field("Original Deadline", project.originalDeadline ? formatAdminDate(project.originalDeadline) : "Not recorded")}
        {field("Target deadline", project.targetDeadline ? formatAdminDate(project.targetDeadline) : "—")}
        {field("Release date", project.actualReleaseDate ? formatAdminDate(project.actualReleaseDate) : "—")}
        {field("Funding source", project.fundingSourceName?.trim() || "—")}
        {field("Next due commitment", overview.nextDueDate ? formatAdminDate(overview.nextDueDate) : "None")}
      </div>
      {project.notes?.trim() ? (
        <div className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Project notes</p>
          <details className="mt-2"><summary className="text-xs text-zinc-400">Read notes</summary><p className="mt-3 whitespace-pre-wrap text-sm text-zinc-400">{project.notes}</p></details>
        </div>
      ) : null}
    </div>
  );
}

function accentFromId(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue} 35% 42%)`;
}

function commitmentRowTone(status: string): string {
  const s = status.toUpperCase();
  if (s === "CANCELLED") return "opacity-60 saturate-50";
  if (s === "PAID") return "opacity-[0.88] saturate-75 bg-emerald-950/20 ring-1 ring-inset ring-emerald-900/35";
  return "";
}

function ProjectTabsNav({ projectId, activeTab }: { projectId: string; activeTab: ProjectTab }) {
  return (
    <nav className="flex flex-wrap gap-1 border-b border-zinc-800 pb-px">
      {PROJECT_TABS.map((tab) => {
        const active = tab === activeTab;
        return (
          <Link
            key={tab}
            href={`/admin/projects/${projectId}?tab=${tab}`}
            className={`rounded-t-md px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? "border border-b-0 border-zinc-700 bg-zinc-900/80 text-white"
                : "text-zinc-500 hover:bg-zinc-900/40 hover:text-zinc-300"
            }`}
          >
            {PROJECT_TAB_LABELS[tab] ?? tab}
          </Link>
        );
      })}
    </nav>
  );
}

function AddCommitmentModal({
  projectId,
  onClose,
  canManageBudgetLocks,
}: {
  projectId: string;
  onClose: () => void;
  canManageBudgetLocks: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const { budgetLineOnly, syncFromForm, setBudgetLineOnlyManual } = useCommitmentBudgetLineAuto({
    person: "",
    role: "",
    isBudgetLine: false,
  });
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

  const handleFormChange = useCallback(() => {
    const form = formRef.current;
    if (!form) return;
    const budgetFlag = syncFromForm(form);
    requestAnimationFrame(() => {
      setDirty(formSignature(form, `b:${budgetFlag ? "1" : "0"}`) !== baselineRef.current);
    });
  }, [syncFromForm]);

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
    <AdminModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]" role="presentation" onClick={requestClose}>
      <div role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">{FORM_LABELS.newCommitmentTitle}</h2>
          <button type="button" disabled={pending} onClick={requestClose} className="rounded-lg border border-zinc-700 px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-900 disabled:opacity-50">Close</button>
        </div>
        <form ref={formRef} onSubmit={handleSubmit} onInput={handleFormChange} onChange={handleFormChange} className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentPerson">{FORM_LABELS.personOptional}</ColumnHint>
            <input name="personName" disabled={budgetLineOnly} placeholder="e.g. yMoon" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <span>{FORM_LABELS.whatIsThisFor}</span>
            <input required name="roleSlot" placeholder="e.g. Builder, Ads" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
            <input type="checkbox" checked={budgetLineOnly} onChange={(e) => { setBudgetLineOnlyManual(e.target.checked); requestAnimationFrame(recomputeDirty); }} className="shrink-0 rounded border-zinc-600" />
            <span>{FORM_LABELS.budgetLineOnly}</span>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentAmount">{FORM_LABELS.amount}</ColumnHint>
            <input required name="amount" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentCurrency">{FORM_LABELS.currency}</ColumnHint>
            <select name="currency" defaultValue="USD" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
              <option value="USD">USD</option>
              <option value="ROBUX">ROBUX</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentDue">{COLUMN_LABELS.due}</ColumnHint>
            <input name="dueDate" type="date" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            <ColumnHint helpKey="commitmentStatus">Status</ColumnHint>
            <select name="status" defaultValue="APPROVED" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
              {commitmentStatusOptionsForSelect().map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
            <input type="hidden" name="agreementNeedsReview" value="off" />
            <input type="checkbox" name="agreementNeedsReview" defaultChecked className="rounded border-zinc-600" />
            {FORM_LABELS.needsAgreement}
          </label>
          {canManageBudgetLocks ? (
            <label className="flex items-center gap-2 text-sm text-zinc-300 sm:col-span-2">
              <input type="hidden" name="isLocked" value="off" />
              <input type="checkbox" name="isLocked" className="rounded border-zinc-600" />
              Lock this commitment so only owners can edit it
            </label>
          ) : null}
          <div className="sm:col-span-2 flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">{pending ? "Adding…" : FORM_LABELS.addCommitment}</button>
          </div>
        </form>
      </div>
      </div>
    </AdminModalPortal>
  );
}

function CommitmentsTabContent({
  commitmentRows,
  robuxToUsd,
  onPay,
  onEdit,
  onDelete,
  deletingCommitmentId,
  deleteCommitmentError,
  onEditPayment,
  onDeletePayment,
  onAddCost,
  canManageBudgetLocks,
}: {
  commitmentRows: WorkspaceCommitmentRow[];
  robuxToUsd: number;
  onPay: (row: WorkspaceCommitmentRow) => void;
  onEdit: (row: WorkspaceCommitmentRow) => void;
  onDelete: (row: WorkspaceCommitmentRow) => void;
  deletingCommitmentId: string | null;
  deleteCommitmentError: string | null;
  onEditPayment: (p: EditablePaymentRow) => void;
  onDeletePayment: (p: EditablePaymentRow) => void;
  onAddCost: () => void;
  canManageBudgetLocks: boolean;
}) {
  const sorted = useMemo(() => [...commitmentRows].sort(compareWorkspaceCommitmentRows), [commitmentRows]);

  return (
    <div className="space-y-4">
      {deleteCommitmentError ? (
        <p className="rounded-lg border border-rose-900/50 bg-rose-950/25 px-3 py-2 text-sm text-rose-200">{deleteCommitmentError}</p>
      ) : null}
      {sorted.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center">
          <p className="text-sm text-zinc-500">{EMPTY_STATES.noMoneyOwed}</p>
          <button type="button" onClick={onAddCost} className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500">
            {QUICK_ACTIONS.addCost}
          </button>
        </div>
      ) : (
        sorted.map(({ commitment: c, payments: pays, paid }) => {
          const remaining = moneyToNumber(c.amount) - paid;
          const parsed = parseCommitmentPersonSlot(c.personLabel);
          const st = parseCommitmentStatus(c.status);
          const fullyCovered = remaining <= 0.005;
          const payDisabled = st === "CANCELLED" || fullyCovered || !commitmentStatusAllowsPay(st);
          const overdue = isCommitmentOverdue(c.dueDate, c.status);
          const lockedForViewer = c.isLocked && !canManageBudgetLocks;
          return (
            <div key={c.id} className={`rounded-xl border border-zinc-800 bg-zinc-950/40 p-4 pl-5 ${commitmentRowTone(c.status)}`} style={{ borderLeftWidth: 4, borderLeftColor: accentFromId(c.id) }}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-white">{parsed.displayPrimary}</p>
                    {parsed.kind === "open_role" ? <CommitmentOpenRoleBadge /> : null}
                    {parsed.kind === "budget_line" ? <CommitmentBudgetLineBadge /> : null}
                    {c.isLocked ? (
                      <span className="rounded border border-amber-700/60 bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                        Locked
                      </span>
                    ) : null}
                    <CommitmentStatusPill status={c.status} />
                  </div>
                  <p className="mt-1 text-sm text-zinc-400">
                    <CommitmentAmountDisplay amount={moneyToNumber(c.amount)} currency={c.currency} robuxToUsd={robuxToUsd} />
                    <span className="text-zinc-500"> · </span>
                    paid {formatNativeMoney(paid, c.currency)} · remaining <span className="tabular-nums text-emerald-300/90">{formatNativeMoney(remaining, c.currency)}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    <span>Due {formatAdminDate(c.dueDate)}{needsAgreementReview({...c,paid}) ? " · agreement flagged" : ""}</span>
                    {overdue ? <CommitmentOverdueNotice /> : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={lockedForViewer}
                    onClick={() => onEdit({ commitment: c, payments: pays, paid })}
                    className="rounded-lg border border-emerald-700/50 bg-emerald-950/40 px-3 py-1 text-sm font-medium text-emerald-300 hover:bg-emerald-900/50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={deletingCommitmentId === c.id || lockedForViewer}
                    onClick={() => onDelete({ commitment: c, payments: pays, paid })}
                    className="rounded-lg border border-zinc-700 px-3 py-1 text-sm font-medium text-zinc-400 hover:border-rose-700/70 hover:text-rose-300 disabled:opacity-50"
                  >
                    {deletingCommitmentId === c.id ? "Deleting…" : "Delete"}
                  </button>
                  {st === "PLANNED" && !fullyCovered ? (
                    <span className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-500">Not ready to pay yet</span>
                  ) : (
                    <button type="button" disabled={payDisabled} onClick={() => onPay({ commitment: c, payments: pays, paid })} className="rounded-lg bg-emerald-700/80 px-3 py-1 text-sm font-medium text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40">{QUICK_ACTIONS.recordPayment}</button>
                  )}
                </div>
              </div>
              {pays.length > 0 ? (
                <div className="mt-3 border-t border-zinc-800 pt-3">
                  <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
                    <table className="w-full min-w-[480px] text-left text-sm">
                      <thead className="bg-zinc-900/80 text-[10px] uppercase tracking-wider text-zinc-500">
                        <tr>
                          <th className="px-2 py-2">Date</th>
                          <th className="px-2 py-2 text-right">Amount</th>
                          <th className="px-2 py-2">Method</th>
                          <th className="px-2 py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/80">
                        {pays.map((p) => (
                          <tr key={p.id} className="text-zinc-300">
                            <td className="px-2 py-2">{formatAdminDate(p.paidAtIso.slice(0, 10))}</td>
                            <td className="px-2 py-2 text-right tabular-nums text-emerald-200/90">{formatNativeMoney(moneyToNumber(p.amount), p.currency)}</td>
                            <td className="px-2 py-2 text-zinc-400">{p.method ?? "—"}</td>
                            <td className="px-2 py-2 text-right">
                              <button type="button" onClick={() => onEditPayment(p)} className="rounded border border-emerald-800/50 px-2 py-0.5 text-xs text-emerald-300 hover:bg-emerald-900/40">Edit</button>
                              <button type="button" onClick={() => onDeletePayment(p)} className="ml-2 rounded border border-zinc-600 px-2 py-0.5 text-xs text-zinc-400 hover:text-rose-300">Delete</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );
}

function PaymentsTabContent({
  commitmentRows,
  onEditPayment,
  onDeletePayment,
  onRecordPayment,
}: {
  commitmentRows: WorkspaceCommitmentRow[];
  onEditPayment: (p: EditablePaymentRow) => void;
  onDeletePayment: (p: EditablePaymentRow) => void;
  onRecordPayment: () => void;
}) {
  const flat = useMemo(() => {
    const rows: Array<EditablePaymentRow & { personLabel: string }> = [];
    for (const { commitment: c, payments: pays } of commitmentRows) {
      for (const p of pays) {
        rows.push({ ...p, personLabel: c.personLabel });
      }
    }
    return rows.sort((a, b) => b.paidAtIso.localeCompare(a.paidAtIso));
  }, [commitmentRows]);

  if (flat.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center">
        <p className="text-sm text-zinc-500">{EMPTY_STATES.noPayments}</p>
        <button type="button" onClick={onRecordPayment} className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500">
          {QUICK_ACTIONS.recordPayment}
        </button>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-700/50 bg-zinc-900/30">
      <table className="min-w-[640px] text-left text-sm">
        <thead className="border-b border-zinc-700/50 bg-zinc-900/80 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          <tr>
            <th className="px-3 py-3">Date</th>
            <th className="px-3 py-3">Person / slot</th>
            <th className="px-3 py-3 text-right">Amount</th>
            <th className="px-3 py-3">Paid from</th>
            <th className="px-3 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/80">
          {flat.map((p) => (
            <tr key={p.id} className="text-zinc-300">
              <td className="px-3 py-3">{formatAdminDate(p.paidAtIso.slice(0, 10))}</td>
              <td className="px-3 py-3">{parseCommitmentPersonSlot(p.personLabel).displayPrimary}</td>
              <td className="px-3 py-3 text-right tabular-nums text-emerald-200/90">{formatNativeMoney(moneyToNumber(p.amount), p.currency)}</td>
              <td className="px-3 py-3 text-zinc-400">{p.method ?? "—"}</td>
              <td className="px-3 py-3 text-right">
                <button type="button" onClick={() => onEditPayment(p)} className="rounded border border-emerald-800/50 px-2 py-0.5 text-xs text-emerald-300">Edit</button>
                <button type="button" onClick={() => onDeletePayment(p)} className="ml-2 rounded border border-zinc-600 px-2 py-0.5 text-xs text-zinc-400 hover:text-rose-300">Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NotesTabContent({ projectId, project, activity }: { projectId: string; project: ProjectWorkspaceProject; activity: ProjectActivityEntry[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const submit = async (formData: FormData) => {
    setPending(true);
    try {
      await updateProjectNotesAction(projectId, formData);
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-8">
      <form action={submit} className="grid gap-4 rounded-xl border border-zinc-800 bg-zinc-950/40 p-5 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
          <ColumnHint helpKey="projectNotes">Project notes</ColumnHint>
          <textarea name="notes" rows={4} defaultValue={project.notes ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
        </label>
        <div className="sm:col-span-2">
          <button type="submit" disabled={pending} className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">{pending ? "Saving…" : "Save notes"}</button>
        </div>
      </form>

      <section>
        <h3 className="mb-3 text-base font-semibold text-white">Activity</h3>
        {activity.length === 0 ? (
          <p className="text-sm text-zinc-500">No activity recorded yet.</p>
        ) : (
          <ul className="space-y-2">
            {activity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg border border-zinc-800/80 bg-zinc-950/40 px-3 py-2 text-sm">
                <span className="font-medium text-zinc-400">{formatAdminDate(entry.createdAtIso.slice(0, 10))}</span>
                <span className="text-zinc-500">·</span>
                <span className="text-zinc-200">{entry.summary}</span>
                {entry.actorLabel ? <span className="text-xs text-zinc-600">({entry.actorLabel})</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SettingsTabContent({
  project,
  fundingSources,
  studios,
  canManageSettings,
}: {
  project: ProjectWorkspaceProject;
  fundingSources: Array<{ id: string; name: string }>;
  studios: ProjectStudioOption[];
  canManageSettings: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const archived = project.archivedAt != null;

  if (!canManageSettings) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-5 text-sm text-zinc-400">
        Only owners can edit project settings and overall project budgets.
      </div>
    );
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setPending(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      await updateProjectAction(project.id, formData);
      setSaveMessage("Saved");
      router.refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setPending(false);
    }
  };

  const handleArchive = async () => {
    if (!window.confirm(archived ? "Restore this project from archive?" : "Archive this project? It will be hidden from dashboards.")) return;
    if (archived) await unarchiveProjectAction(project.id);
    else await archiveProjectAction(project.id);
    router.refresh();
  };

  const handleDelete = async () => {
    if (!window.confirm("Permanently delete this project? This cannot be undone.")) return;
    setDeletePending(true);
    setDeleteError(null);
    try {
      await deleteProjectAction(project.id);
      router.push("/admin/projects");
      router.refresh();
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setDeletePending(false);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={submit} onInput={() => { setSaveMessage(null); setSaveError(null); }} className="grid gap-4 rounded-xl border border-zinc-800 bg-zinc-950/40 p-5 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm text-zinc-400">
          <ColumnHint helpKey="projectName">Name</ColumnHint>
          <input required name="name" defaultValue={project.name} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-zinc-400">
          <ColumnHint helpKey="studio">Owning studio</ColumnHint>
          <select
            required
            name="owningStudioId"
            defaultValue={project.owningStudioId}
            className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100"
          >
            {studios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-zinc-400">
          <ColumnHint helpKey="fundingSource">Funding source</ColumnHint>
          <select name="fundingSourceId" defaultValue={project.fundingSourceId ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
            <option value="">—</option>
            {fundingSources.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
        </label>
        <ProjectOpsFields project={project} showNotes />
        <p className="sm:col-span-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">Budget</p>
        <label className="flex flex-col gap-1 text-sm text-zinc-400">
          <ColumnHint helpKey="projectBudgetUsd">Project USD budget</ColumnHint>
          <input name="projectBudgetAmount" defaultValue={project.projectBudgetAmount ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-zinc-400">
          <ColumnHint helpKey="robuxBudget">Robux budget</ColumnHint>
          <input name="robuxBudgetAlloc" defaultValue={project.robuxBudgetAlloc ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={pending} className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">{pending ? "Saving…" : "Save project"}</button>
          {saveMessage ? <span role="status" className="text-sm font-medium text-emerald-300">{saveMessage}</span> : null}
          {saveError ? <span role="alert" className="text-sm font-medium text-rose-300">{saveError}</span> : null}
        </div>
      </form>

      <section className="rounded-xl border border-rose-900/40 bg-rose-950/20 p-5">
        <h3 className="text-base font-semibold text-rose-100">Danger zone</h3>
        <p className="mt-1 text-sm text-zinc-500">Archive hides the project from dashboards. Delete only works when there are no commitments or payments.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={handleArchive} className="rounded border border-zinc-600 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-900">
            {archived ? "Unarchive project" : "Archive project"}
          </button>
          <button type="button" disabled={deletePending} onClick={handleDelete} className="rounded border border-rose-700/60 bg-rose-950/40 px-4 py-2 text-sm text-rose-200 hover:bg-rose-900/40 disabled:opacity-50">
            {deletePending ? "Deleting…" : "Delete project"}
          </button>
        </div>
        {deleteError ? <p className="mt-3 text-sm text-rose-300">{deleteError}</p> : null}
      </section>
    </div>
  );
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
  activity,
  fundingSources,
  projectOptions,
  studios,
  canManageSettings,
  canManageBudgetLocks,
  reportedAdvertising = [],
  canViewAdvertisingLedger = false,
  advertisingFinancials,
}: {
  projectId: string;
  studioSlug: string;
  studioName: string;
  isOverhead: boolean;
  robuxToUsd: number;
  accountNames: string[];
  project: ProjectWorkspaceProject;
  commitmentRows: WorkspaceCommitmentRow[];
  activity: ProjectActivityEntry[];
  fundingSources: Array<{ id: string; name: string }>;
  projectOptions: CommitmentProjectOption[];
  studios: ProjectStudioOption[];
  canManageSettings: boolean;
  canManageBudgetLocks: boolean;
  reportedAdvertising?: AdvertisingGameCost[];
  canViewAdvertisingLedger?: boolean;
  advertisingFinancials?: AdvertisingGameFinancials;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = parseProjectTab(searchParams.get("tab"));
  const [addCommitment, setAddCommitment] = useState(false);
  const [editingCommitment, setEditingCommitment] = useState<WorkspaceCommitmentRow | null>(null);
  const [payTarget, setPayTarget] = useState<WorkspaceCommitmentRow | null>(null);
  const [editingPayment, setEditingPayment] = useState<EditablePaymentRow | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<EditablePaymentRow | null>(null);
  const [pendingDelPay, setPendingDelPay] = useState(false);
  const [deletingCommitmentId, setDeletingCommitmentId] = useState<string | null>(null);
  const [deleteCommitmentError, setDeleteCommitmentError] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get("action") === "add" && activeTab === "commitments") {
      setAddCommitment(true);
    }
  }, [searchParams, activeTab]);

  const defaultPayMethod = useMemo(() => {
    if (studioSlug === "gmg" && accountNames.includes(COFFEE_PartnerStudio_FUND_LEDGER_NAME)) {
      return COFFEE_PartnerStudio_FUND_LEDGER_NAME;
    }
    return undefined;
  }, [studioSlug, accountNames]);

  const overview = useMemo(() => currentProjectOverview(commitmentRows, robuxToUsd), [commitmentRows, robuxToUsd]);
  const archived = project.archivedAt != null;

  const navigateTab = useCallback(
    (tab: ProjectTab, action?: string) => {
      const params = new URLSearchParams();
      params.set("tab", tab);
      if (action) params.set("action", action);
      router.push(`/admin/projects/${projectId}?${params.toString()}`);
    },
    [projectId, router],
  );

  const nextActions = useMemo(
    () =>
      buildProjectNextActions(commitmentRows, {
        onPay: (row) => {
          const full = commitmentRows.find((r) => r.commitment.id === row.commitment.id);
          if (full) setPayTarget(full);
        },
        onOpenMoneyOwed: () => navigateTab("commitments"),
      }),
    [commitmentRows, navigateTab],
  );

  const singlePayableRow = useMemo(() => {
    const payable = commitmentRows.filter((row) => {
      const st = parseCommitmentStatus(row.commitment.status);
      if (!commitmentStatusAllowsPay(st)) return false;
      return moneyToNumber(row.commitment.amount) - row.paid > 0.005;
    });
    return payable.length === 1 ? payable[0]! : null;
  }, [commitmentRows]);

  const deadlineLine = project.targetDeadline
    ? `Deadline: ${formatAdminDate(project.targetDeadline)}`
    : null;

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

  const handleDeleteCommitment = useCallback(
    async (row: WorkspaceCommitmentRow) => {
      const hasPayments = row.payments.length > 0;
      const message = hasPayments
        ? "This commitment has payment history, so it cannot be deleted until its payments are deleted. Try deleting the payments first, or cancel the commitment instead."
        : "Delete this commitment? This cannot be undone.";
      if (!window.confirm(message)) return;
      setDeletingCommitmentId(row.commitment.id);
      setDeleteCommitmentError(null);
      try {
        await deleteCommitmentAction(row.commitment.id);
        router.refresh();
      } catch (e) {
        setDeleteCommitmentError(e instanceof Error ? e.message : "Delete failed");
      } finally {
        setDeletingCommitmentId(null);
      }
    },
    [router],
  );

  return (
    <div className="space-y-6">
      {isOverhead ? (
        <div className="rounded-lg border border-amber-700/40 bg-amber-950/25 px-4 py-3 text-sm text-amber-100/90">
          Internal overhead bucket. Commitments still live here; this line is kept out of the main game budget table on the overview.
        </div>
      ) : null}
      {archived ? (
        <div className="rounded-lg border border-zinc-600 bg-zinc-950/60 px-4 py-3 text-sm text-zinc-400">
          This project is archived and hidden from active dashboards. Unarchive from Settings to restore.
        </div>
      ) : null}

      <OpsNextActionPanel items={nextActions} deadlineLine={deadlineLine} />

      <section className="rounded-xl border border-zinc-700/50 bg-zinc-900/35 p-5 shadow-inner shadow-black/20">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StudioBadge slug={studioSlug} name={studioName} href={`/admin/projects?studio=${encodeURIComponent(studioSlug)}`} />
              <span className="rounded-md border border-zinc-600 px-2 py-0.5 text-xs text-zinc-400">{projectStatusLabel(project.status)}</span>
              {archived ? <span className="rounded-md border border-zinc-600 px-2 py-0.5 text-xs text-zinc-500">🔒 Archived</span> : null}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">{project.name}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManageSettings ? <button type="button" onClick={() => navigateTab("settings")} className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800">{QUICK_ACTIONS.edit}</button> : null}
            <button type="button" onClick={() => { navigateTab("commitments", "add"); setAddCommitment(true); }} className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800">{QUICK_ACTIONS.addCost}</button>
            <button
              type="button"
              onClick={() => {
                if (singlePayableRow) setPayTarget(singlePayableRow);
                else navigateTab("payments");
              }}
              className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
            >
              {QUICK_ACTIONS.recordPayment}
            </button>
            <button type="button" onClick={() => navigateTab("notes")} className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800">{QUICK_ACTIONS.addNote}</button>
            {canManageSettings ? <button type="button" onClick={() => navigateTab("settings")} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm font-medium text-zinc-400 hover:bg-zinc-900">{QUICK_ACTIONS.archive}</button> : null}
          </div>
        </div>
        <div className="mt-5">
          <ProjectTabsNav projectId={projectId} activeTab={activeTab} />
        </div>
        <div className="mt-6">
          {activeTab === "overview" ? (
            <div className="space-y-6">
              <OpsSummaryPanel project={project} overview={overview} />
              {!isOverhead ? <BudgetOverviewPanel project={project} overview={overview} advertising={advertisingFinancials} /> : null}
              <ProjectAdvertisingCosts rows={reportedAdvertising} canViewLedger={canViewAdvertisingLedger} />
            </div>
          ) : null}
          {activeTab === "commitments" ? (
            <CommitmentsTabContent
              commitmentRows={commitmentRows}
              robuxToUsd={robuxToUsd}
              onPay={setPayTarget}
              onEdit={setEditingCommitment}
              onDelete={handleDeleteCommitment}
              deletingCommitmentId={deletingCommitmentId}
              deleteCommitmentError={deleteCommitmentError}
              onEditPayment={setEditingPayment}
              onDeletePayment={setDeletingPayment}
              onAddCost={() => {
                setAddCommitment(true);
              }}
              canManageBudgetLocks={canManageBudgetLocks}
            />
          ) : null}
          {activeTab === "payments" ? (
            <PaymentsTabContent
              commitmentRows={commitmentRows}
              onEditPayment={setEditingPayment}
              onDeletePayment={setDeletingPayment}
              onRecordPayment={() => {
                if (singlePayableRow) setPayTarget(singlePayableRow);
                else navigateTab("commitments");
              }}
            />
          ) : null}
          {activeTab === "notes" ? <NotesTabContent projectId={projectId} project={project} activity={activity} /> : null}
          {activeTab === "settings" ? (
            <SettingsTabContent project={project} fundingSources={fundingSources} studios={studios} canManageSettings={canManageSettings} />
          ) : null}
        </div>
      </section>

      {addCommitment ? (
        <AddCommitmentModal
          projectId={projectId}
          onClose={() => setAddCommitment(false)}
          canManageBudgetLocks={canManageBudgetLocks}
        />
      ) : null}
      {editingCommitment ? (
        <CommitmentEditModal
          key={editingCommitment.commitment.id}
          row={workspaceRowToEditTarget(editingCommitment, projectId)}
          projectOptions={projectOptions}
          canManageBudgetLocks={canManageBudgetLocks}
          onClose={() => setEditingCommitment(null)}
          onOpenPay={() => {
            const target = editingCommitment;
            setEditingCommitment(null);
            setPayTarget(target);
          }}
        />
      ) : null}
      {payTarget ? (
        <RecordPaymentModal open onClose={() => setPayTarget(null)} commitmentId={payTarget.commitment.id} currency={payTarget.commitment.currency} projectId={projectId} defaultAmount={Math.max(0, moneyToNumber(payTarget.commitment.amount) - payTarget.paid)} accountNames={accountNames} defaultMethod={defaultPayMethod} />
      ) : null}
      {editingPayment ? <EditPaymentModal row={editingPayment} accountNames={accountNames} onClose={() => setEditingPayment(null)} /> : null}
      {deletingPayment ? (
        <AdminModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation" onClick={() => setDeletingPayment(null)}>
          <div role="dialog" aria-modal="true" className="max-w-sm rounded-xl border border-zinc-700 bg-zinc-950 p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm text-zinc-300">Delete this payment ({formatNativeMoney(moneyToNumber(deletingPayment.amount), deletingPayment.currency)})?</p>
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={pendingDelPay} onClick={confirmDeletePayment} className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50">{pendingDelPay ? "Deleting…" : "Delete"}</button>
              <button type="button" onClick={() => setDeletingPayment(null)} className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm text-zinc-300">Cancel</button>
            </div>
          </div>
          </div>
        </AdminModalPortal>
      ) : null}
    </div>
  );
}

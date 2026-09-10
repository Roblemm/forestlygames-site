"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { deleteCommitmentAction } from "@/app/admin/actions/commitments";
import { ColumnHint } from "@/components/admin/ColumnHint";
import { CommitmentEditModal, type CommitmentEditTarget } from "@/components/admin/CommitmentEditModal";
import { CommitmentOverdueNotice } from "@/components/admin/CommitmentOverdueNotice";
import { CommitmentPersonSlotCell } from "@/components/admin/CommitmentPersonSlotCell";
import { CommitmentStatusPill } from "@/components/admin/CommitmentStatusPill";
import { ProjectPill } from "@/components/admin/ProjectPill";
import { RecordPaymentModal } from "@/components/admin/RecordPaymentModal";
import { StudioBadge } from "@/components/admin/StudioBadge";
import { commitmentStatusAllowsPay, compareCommitmentsOpenFirst, isCommitmentOverdue, parseCommitmentStatus } from "@/lib/budget/commitment-status";
import { COFFEE_PartnerStudio_FUND_LEDGER_NAME } from "@/lib/budget/coffee-gmg-fund";
import type { CommitmentAdminListRow } from "@/lib/budget/queries/commitments-admin";
import { formatAdminDate, studioShorthandFromSlug } from "@/lib/format-admin";
import { formatUsd } from "@/lib/format-money";
import { COLUMN_LABELS, EMPTY_STATES, FILTER_LABELS, QUICK_ACTIONS } from "@/lib/ops/ui-copy";

type ProjectOption = { id: string; name: string };

function toNum(v: string | null | undefined): number {
  if (v == null || v === "") return 0;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function CommitmentAmountCell({
  amount,
  currency,
  robuxToUsd,
}: {
  amount: string | null;
  currency: string | null;
  robuxToUsd: number;
}) {
  const c = (currency ?? "USD").toUpperCase();
  const n = toNum(amount);
  const usdLabel = formatUsd(n);

  if (c === "ROBUX") {
    const rate = robuxToUsd > 0 ? robuxToUsd : 0.0035;
    const native = Math.round(n / rate);
    return (
      <span className="tabular-nums text-zinc-100" title={`USD equivalent: ${usdLabel}`}>
        <span className="font-medium text-emerald-400">R$</span>
        {new Intl.NumberFormat("en-US").format(native)}
      </span>
    );
  }

  return <span className="tabular-nums text-zinc-100">{usdLabel}</span>;
}

function toEditTarget(row: CommitmentAdminListRow): CommitmentEditTarget {
  return {
    id: row.id,
    projectId: row.projectId,
    personLabel: row.personLabel,
    amount: row.amount,
    currency: row.currency,
    dueDate: row.dueDate,
    status: row.status,
    agreementNeedsReview: row.agreementNeedsReview,
    isLocked: row.isLocked,
    notes: row.notes,
    totalPaid: row.totalPaid,
  };
}

type OwedFilter = "all" | "owed";
type SortKey = "openFirst" | "studio" | "project" | "person" | "amount" | "due" | "paid" | "status" | "notes";
type SortDir = "asc" | "desc";

function commitmentStatusRank(status: string): number {
  const s = parseCommitmentStatus(status);
  if (s === "APPROVED") return 0;
  if (s === "PLANNED") return 1;
  if (s === "PAID") return 2;
  if (s === "CANCELLED") return 3;
  return 4;
}

function dueKeyForSort(iso: string | null | undefined, nullsLast: boolean): string {
  if (iso == null || iso === "") return nullsLast ? "9999-12-31" : "0000-00-00";
  return iso;
}

function isOwedCommitment(status: string): boolean {
  const s = parseCommitmentStatus(status);
  return s === "APPROVED" || s === "PLANNED";
}

export function CommitmentsPanel({
  rows,
  projectOptions,
  robuxToUsd,
  accountNames,
  canManageBudgetLocks = true,
  initialEditId,
}: {
  rows: CommitmentAdminListRow[];
  projectOptions: ProjectOption[];
  robuxToUsd: number;
  accountNames: string[];
  canManageBudgetLocks?: boolean;
  initialEditId?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<CommitmentAdminListRow | null>(() => rows.find(row=>row.id===initialEditId) ?? null);
  const [payTarget, setPayTarget] = useState<CommitmentAdminListRow | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [owedFilter, setOwedFilter] = useState<OwedFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("openFirst");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const payDefaultMethod = useMemo(() => {
    if (!payTarget) return undefined;
    if (payTarget.studioSlug === "gmg" && accountNames.includes(COFFEE_PartnerStudio_FUND_LEDGER_NAME)) {
      return COFFEE_PartnerStudio_FUND_LEDGER_NAME;
    }
    return undefined;
  }, [payTarget, accountNames]);

  const toggleSort = useCallback(
    (key: SortKey) => {
      if (sortKey === key) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(key);
        setSortDir("asc");
      }
    },
    [sortKey],
  );

  const displayRows = useMemo(() => {
    let list = rows;
    if (owedFilter === "owed") {
      list = list.filter((r) => isOwedCommitment(r.status));
    }
    const dir = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      let c = 0;
      switch (sortKey) {
        case "openFirst":
          c = compareCommitmentsOpenFirst(
            { status: a.status, dueDate: a.dueDate, personLabel: a.personLabel },
            { status: b.status, dueDate: b.dueDate, personLabel: b.personLabel },
          );
          break;
        case "studio":
          c = a.studioSlug.localeCompare(b.studioSlug);
          break;
        case "project":
          c = a.projectName.localeCompare(b.projectName);
          break;
        case "person":
          c = a.personLabel.localeCompare(b.personLabel);
          break;
        case "amount":
          c = toNum(a.amount) - toNum(b.amount);
          break;
        case "due":
          c = dueKeyForSort(a.dueDate, sortDir === "asc").localeCompare(dueKeyForSort(b.dueDate, sortDir === "asc"));
          break;
        case "paid": {
          const ap = a.lastPaidAtIso ?? "";
          const bp = b.lastPaidAtIso ?? "";
          c = ap.localeCompare(bp);
          break;
        }
        case "status": {
          c = commitmentStatusRank(a.status) - commitmentStatusRank(b.status);
          if (c === 0) {
            const oa = isCommitmentOverdue(a.dueDate, a.status) ? 0 : 1;
            const ob = isCommitmentOverdue(b.dueDate, b.status) ? 0 : 1;
            c = oa - ob;
          }
          if (c === 0) {
            c = dueKeyForSort(a.dueDate, true).localeCompare(dueKeyForSort(b.dueDate, true));
          }
          break;
        }
        case "notes":
          c = (a.notes ?? "").localeCompare(b.notes ?? "");
          break;
        default:
          c = 0;
      }
      if (c !== 0) return c * dir;
      return a.personLabel.localeCompare(b.personLabel);
    });
  }, [rows, owedFilter, sortKey, sortDir]);

  const sortHint = (key: SortKey) => (sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "");

  const setOpenFirstSort = useCallback(() => {
    setSortKey("openFirst");
    setSortDir("asc");
  }, []);

  const toggleOpenFirstDir = useCallback(() => {
    setSortKey("openFirst");
    setSortDir((d) => (d === "asc" ? "desc" : "asc"));
  }, []);

  const handleDelete = useCallback(
    async (row: CommitmentAdminListRow) => {
      const hasPayments = row.paymentCount > 0 || row.totalPaid > 0.005;
      const message = hasPayments
        ? "This commitment has payment history, so it cannot be deleted until its payments are deleted. Try deleting the payments first, or cancel the commitment instead."
        : `Delete this commitment for ${row.personLabel}? This cannot be undone.`;
      if (!window.confirm(message)) return;
      setDeletingId(row.id);
      setDeleteError(null);
      try {
        await deleteCommitmentAction(row.id);
        router.refresh();
      } catch (e) {
        setDeleteError(e instanceof Error ? e.message : "Delete failed");
      } finally {
        setDeletingId(null);
      }
    },
    [router],
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500">Show:</span>
        <button
          type="button"
          onClick={() => setOwedFilter("all")}
          className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
            owedFilter === "all"
              ? "border-zinc-500 bg-zinc-800 text-zinc-100"
              : "border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
          }`}
        >
          {FILTER_LABELS.all}
        </button>
        <button
          type="button"
          onClick={() => setOwedFilter("owed")}
          className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
            owedFilter === "owed"
              ? "border-amber-600/60 bg-amber-950/50 text-amber-100"
              : "border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
          }`}
          title="Approved and planned lines you still owe."
        >
          {FILTER_LABELS.stillOwe}
        </button>
        <span className="hidden h-4 w-px shrink-0 bg-zinc-700/90 sm:block" aria-hidden />
        <span className="text-xs text-zinc-500">Order</span>
        <button
          type="button"
          onClick={() => {
            if (sortKey === "openFirst") toggleOpenFirstDir();
            else setOpenFirstSort();
          }}
          className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
            sortKey === "openFirst"
              ? "border-emerald-600/55 bg-emerald-950/45 text-emerald-100"
              : "border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
          }`}
          title="Unpaid (APPROVED / PLANNED) first, overdue before not, then earliest due; paid and cancelled sink to the bottom."
        >
          {FILTER_LABELS.unpaidFirst}{sortKey === "openFirst" ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
        </button>
        {sortKey === "openFirst" && sortDir === "asc" ? (
          <span className="text-xs text-zinc-600">Still owe on top; overdue rows are highlighted.</span>
        ) : null}
      </div>
      {deleteError ? (
        <p className="mb-3 rounded-lg border border-rose-900/50 bg-rose-950/25 px-3 py-2 text-sm text-rose-200">{deleteError}</p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-zinc-700/50 bg-zinc-900/30 shadow-inner shadow-black/20">
        <table className="w-full min-w-[1100px] table-fixed border-collapse text-left text-sm">
          <colgroup>
            <col className="w-[7%]" />
            <col className="w-[13%]" />
            <col className="w-[16%]" />
            <col className="w-[10%]" />
            <col className="w-[9%]" />
            <col className="w-[11%]" />
            <col className="w-[9%]" />
            <col className="w-[5%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead className="border-b border-zinc-700/50 bg-zinc-900/90 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-2 py-3 align-bottom" aria-sort={sortKey === "studio" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                <button type="button" onClick={() => toggleSort("studio")} className="cursor-pointer text-left hover:text-zinc-200">
                  <ColumnHint helpKey="studio">Studio{sortHint("studio")}</ColumnHint>
                </button>
              </th>
              <th className="px-2 py-3 align-bottom" aria-sort={sortKey === "project" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                <button type="button" onClick={() => toggleSort("project")} className="cursor-pointer text-left hover:text-zinc-200">
                  <ColumnHint helpKey="projectName">Project{sortHint("project")}</ColumnHint>
                </button>
              </th>
              <th className="px-2 py-3 align-bottom" aria-sort={sortKey === "person" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                <button type="button" onClick={() => toggleSort("person")} className="cursor-pointer text-left hover:text-zinc-200">
                  <ColumnHint helpKey="commitmentPerson">Person / slot{sortHint("person")}</ColumnHint>
                </button>
              </th>
              <th
                className="px-2 py-3 align-bottom text-right"
                aria-sort={sortKey === "amount" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
              >
                <button type="button" onClick={() => toggleSort("amount")} className="inline-flex w-full cursor-pointer justify-end hover:text-zinc-200">
                  <ColumnHint helpKey="commitmentAmount">Amount{sortHint("amount")}</ColumnHint>
                </button>
              </th>
              <th className="px-2 py-3 align-bottom" aria-sort={sortKey === "due" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                <button type="button" onClick={() => toggleSort("due")} className="cursor-pointer text-left hover:text-zinc-200">
                  <ColumnHint helpKey="commitmentDue">Due{sortHint("due")}</ColumnHint>
                </button>
              </th>
              <th className="px-2 py-3 align-bottom" aria-sort={sortKey === "paid" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                <button type="button" onClick={() => toggleSort("paid")} className="cursor-pointer text-left hover:text-zinc-200">
                  <ColumnHint helpKey="commitmentPaidColumn">Paid{sortHint("paid")}</ColumnHint>
                </button>
              </th>
              <th className="px-2 py-3 align-bottom" aria-sort={sortKey === "status" ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                <button type="button" onClick={() => toggleSort("status")} className="cursor-pointer text-left hover:text-zinc-200">
                  <ColumnHint helpKey="commitmentStatus">Status{sortHint("status")}</ColumnHint>
                </button>
              </th>
              <th className="px-2 py-3 align-bottom text-center">
                <ColumnHint helpKey="agreementReview">{COLUMN_LABELS.agreement}</ColumnHint>
              </th>
              <th className="px-2 py-3 align-bottom text-right">
                <ColumnHint helpKey="commitmentEditColumn">Edit</ColumnHint>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/90">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-12 text-center text-zinc-500">
                  {EMPTY_STATES.noMoneyOwed}
                </td>
              </tr>
            ) : displayRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-12 text-center text-zinc-500">
                  No rows match this filter.
                </td>
              </tr>
            ) : (
              displayRows.map((r) => {
                const st = parseCommitmentStatus(r.status);
                const tol = 0.005;
                const lineAmount = toNum(r.amount);
                const remaining = lineAmount - r.totalPaid;
                const canPay = commitmentStatusAllowsPay(st) && remaining > tol;
                const overdueHighlight = isCommitmentOverdue(r.dueDate, r.status) && isOwedCommitment(r.status);
                const settledMuted = st === "PAID" || st === "CANCELLED";
                return (
                  <tr
                    key={r.id}
                    className={[
                      "align-top transition-colors",
                      settledMuted ? "opacity-[0.55] saturate-50" : "",
                      overdueHighlight
                        ? "border-l-[3px] border-l-amber-400 bg-amber-950/40 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.18)] hover:bg-amber-950/55"
                        : settledMuted
                          ? "hover:bg-zinc-800/15"
                          : "hover:bg-zinc-800/25",
                    ].join(" ")}
                  >
                    <td className="align-top px-2 py-2.5" title={r.studioName}>
                      <StudioBadge
                        slug={r.studioSlug}
                        name={r.studioName}
                        abbrev={studioShorthandFromSlug(r.studioSlug)}
                        href={`/admin/projects?studio=${encodeURIComponent(r.studioSlug)}`}
                      />
                    </td>
                    <td className="align-top truncate px-2 py-2.5" title={r.projectName}>
                      <ProjectPill projectId={r.projectId} name={r.projectName} href={`/admin/projects/${r.projectId}`} />
                    </td>
                    <td className="align-top px-2 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <CommitmentPersonSlotCell personLabel={r.personLabel} />
                        {r.isLocked ? (
                          <span className="rounded border border-amber-700/60 bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200">
                            Locked
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="align-top px-2 py-2.5 text-right">
                      <CommitmentAmountCell amount={r.amount} currency={r.currency} robuxToUsd={robuxToUsd} />
                    </td>
                    <td className="align-top px-2 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="whitespace-nowrap text-zinc-300">{formatAdminDate(r.dueDate)}</span>
                        {isCommitmentOverdue(r.dueDate, r.status) ? <CommitmentOverdueNotice /> : null}
                      </div>
                    </td>
                    <td className="align-top px-2 py-2.5 text-xs">
                      {canPay ? (
                        <div className="flex flex-col items-start gap-1.5">
                          {r.totalPaid > tol ? (
                            <span className="tabular-nums text-zinc-400" title={`${r.paymentCount} payment(s) · ${formatUsd(r.totalPaid)} of ${formatUsd(lineAmount)}`}>
                              {formatUsd(r.totalPaid)} paid
                            </span>
                          ) : (
                            <span className="text-zinc-600">Unpaid</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setPayTarget(r)}
                            className="cursor-pointer rounded-md bg-emerald-700/90 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600"
                          >
                            {QUICK_ACTIONS.recordPayment}
                          </button>
                          {r.paymentCount > 0 ? (
                            <Link
                              href={`/admin/payments?project=${encodeURIComponent(r.projectId)}`}
                              className="font-medium text-emerald-400/90 hover:text-emerald-300 hover:underline"
                            >
                              Payments{r.paymentCount > 1 ? ` (${r.paymentCount})` : ""}
                            </Link>
                          ) : null}
                        </div>
                      ) : st === "PAID" && r.lastPaidAtIso ? (
                        <div className="space-y-0.5">
                          <div className="whitespace-nowrap text-zinc-300" title={`${r.paymentCount} payment(s) · ${formatUsd(r.totalPaid)}`}>
                            {formatAdminDate(r.lastPaidAtIso.slice(0, 10))}
                          </div>
                          <Link
                            href={`/admin/payments?project=${encodeURIComponent(r.projectId)}`}
                            className={`font-medium hover:underline ${
                              st === "PAID" ? "text-zinc-400 hover:text-zinc-300" : "text-emerald-400 hover:text-emerald-300"
                            }`}
                          >
                            Payments{r.paymentCount > 1 ? ` (${r.paymentCount})` : ""}
                          </Link>
                        </div>
                      ) : st === "PAID" ? (
                        <span className="text-zinc-500">—</span>
                      ) : r.paymentCount > 0 && r.lastPaidAtIso ? (
                        <div className="space-y-0.5">
                          <div className="whitespace-nowrap text-zinc-400" title={`${r.paymentCount} payment(s)`}>
                            {formatAdminDate(r.lastPaidAtIso.slice(0, 10))}
                          </div>
                          <Link
                            href={`/admin/payments?project=${encodeURIComponent(r.projectId)}`}
                            className="font-medium text-emerald-400 hover:text-emerald-300 hover:underline"
                          >
                            Payments{r.paymentCount > 1 ? ` (${r.paymentCount})` : ""}
                          </Link>
                        </div>
                      ) : st === "PLANNED" && remaining > tol ? (
                        <span className="text-xs text-zinc-500">Not ready to pay yet</span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="align-top px-2 py-2.5">
                      <CommitmentStatusPill status={r.status} />
                    </td>
                    <td className="align-top px-2 py-2.5 text-center text-zinc-500">{r.agreementNeedsReview ? "⚠" : "—"}</td>
                    <td className="align-top px-2 py-2.5 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditing(r)}
                          className="cursor-pointer rounded-lg border border-emerald-700/50 bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-900/50"
                        >
                          {QUICK_ACTIONS.edit}
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === r.id}
                          onClick={() => handleDelete(r)}
                          className="cursor-pointer rounded-lg border border-zinc-700 px-2.5 py-1 text-xs font-medium text-zinc-400 hover:border-rose-700/70 hover:text-rose-300 disabled:opacity-50"
                        >
                          {deletingId === r.id ? "Deleting…" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editing ? (
        <CommitmentEditModal
          key={editing.id}
          row={toEditTarget(editing)}
          projectOptions={projectOptions}
          canManageBudgetLocks={canManageBudgetLocks}
          onClose={() => setEditing(null)}
          onOpenPay={() => {
            setEditing(null);
            setPayTarget(editing);
          }}
        />
      ) : null}
      {payTarget ? (
        <RecordPaymentModal
          open
          onClose={() => setPayTarget(null)}
          commitmentId={payTarget.id}
          projectId={payTarget.projectId}
          defaultAmount={Math.max(0, toNum(payTarget.amount) - payTarget.totalPaid)}
          accountNames={accountNames}
          defaultMethod={payDefaultMethod}
        />
      ) : null}
    </>
  );
}

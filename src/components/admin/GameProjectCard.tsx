import Link from "next/link";
import type { ReactNode } from "react";
import { GameProjectStatusPill } from "./ProjectPill";
import { StudioBadge } from "./StudioBadge";
import { formatUsd } from "@/lib/format-money";
import { formatAdminDate } from "@/lib/format-admin";
import { cents } from "@/lib/budget/money";
export type GameProjectCardData = {
  id: string;
  name: string;
  status: string;
  createdAt: Date | string;
  studioSlug: string;
  studioName: string;
  isOverhead?: boolean;
  isAdvertising?: boolean;
  originalDeadline?: string | null;
  actualReleaseDate?: string | null;
  targetDeadline: string | null;
  projectLead: string | null;
  projectBudgetAmount: string | null;
  livePaidUsd: number;
  liveOpenObligationsUsd: number;
  livePlannedUsd: number;
  adPaidUsd?: number;
  adApprovedUsd?: number;
  adPlannedUsd?: number;
  adUntrackedUsd?: number;
  adReportedUsd?: number;
  adRecordedNativeUsd?: number;
  archivedAt: Date | string | null;
};
export function GameProjectCard({
  project: p,
  archiveAction,
  canEditSettings = true,
}: {
  project: GameProjectCardData;
  onArchive?: () => void;
  archiveAction?: ReactNode;
  canEditSettings?: boolean;
}) {
  const budget =
      p.isOverhead || p.projectBudgetAmount === null ? null : Number(p.projectBudgetAmount),
    planned = (p.livePlannedUsd ?? 0) + (p.adPlannedUsd ?? 0);
  const remaining =
    budget === null
      ? null
      : (cents(budget) -
          cents(p.livePaidUsd) -
          cents(p.liveOpenObligationsUsd) - cents(p.adPaidUsd ?? 0) - cents(p.adApprovedUsd ?? 0) - cents(p.adPlannedUsd ?? 0)) /
        100;
  const overdue =
    !!p.targetDeadline &&
    p.targetDeadline < new Date().toISOString().slice(0, 10) &&
    !["Released", "Cancelled", "Paused"].includes(p.status) &&
    !p.archivedAt;
  const href = "/admin/projects/" + p.id;
  return (
    <article className="rounded-xl border border-zinc-700/70 bg-zinc-950/40 px-4 py-3">
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] xl:items-center">
        <div>
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <StudioBadge slug={p.studioSlug} name={p.studioName} />
              <GameProjectStatusPill status={p.status} />
              {p.archivedAt && (
                <span className="text-xs text-zinc-400">
                  Archived · costs retained
                </span>
              )}
            </div>
            <Link
              href={href}
              className="block max-w-full break-words text-lg font-semibold text-white hover:text-emerald-300"
            >
              {p.name}
            </Link>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-xs leading-5 text-zinc-400">
            <p>Original · {p.originalDeadline ? formatAdminDate(p.originalDeadline) : "Not recorded"}</p>
            <p>Released · {p.actualReleaseDate ? formatAdminDate(p.actualReleaseDate) : "Not recorded"}</p>
            <p>{p.projectLead || "Lead unassigned"}</p>
            <p className={overdue ? "text-amber-300" : ""}>
              {p.targetDeadline
                ? `${overdue ? "Target overdue · " : "Target · "}${formatAdminDate(p.targetDeadline)}`
                : "Target not set"}
            </p>
          </div>
        </div>
        <dl className="grid max-w-[40rem] grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
          {(p.isOverhead ? [
            ["Recorded paid", formatUsd(p.livePaidUsd)],
            ["Approved unpaid", formatUsd(p.liveOpenObligationsUsd - p.livePlannedUsd)],
            ["Planned unpaid", formatUsd(p.livePlannedUsd)],
          ] : [
            ["Allocation (incl. tracked ads)", budget === null ? "Not set" : formatUsd(budget)],
            ["Game work paid", formatUsd(p.livePaidUsd)],
            ["Ad cost", formatUsd(p.adPaidUsd ?? 0)],
            ["Untracked ad cost", formatUsd(p.adUntrackedUsd ?? 0)],
            [
              "Still owed (incl. ads)",
              formatUsd((cents(p.liveOpenObligationsUsd) - cents(p.livePlannedUsd ?? 0) + cents(p.adApprovedUsd ?? 0)) / 100),
            ],
            ["Planned", formatUsd(planned)],
            [
              remaining !== null && remaining < 0
                ? "Over budget"
                : "Unassigned",
              remaining === null
                ? "Budget not set"
                : formatUsd(Math.abs(remaining)),
            ],
          ]).map(([label, value], i) => (
            <div key={label}>
              <dt className="text-xs text-zinc-400">{label}</dt>
              <dd
                className={
                  "mt-1 text-lg font-semibold tabular-nums " +
                  (p.isOverhead ? i === 0 ? "text-emerald-300" : "text-zinc-100" : i === 6 && remaining !== null && remaining < 0
                    ? "text-red-400"
                    : i === 2 || i === 3
                    ? "text-rose-300"
                    : i === 1
                    ? "text-emerald-300"
                    : "text-zinc-100")
                }
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <details className="mt-1 text-xs text-zinc-400">
        <summary className="cursor-pointer py-1">Details and actions</summary>
        <p className="py-2">
          {p.isOverhead ? "Ongoing costs have no fixed game allocation here. Review recorded expenses separately from future planning estimates." : "Remaining allocation includes game work and attributed tracked ad payments, approved costs, and planned costs. Untracked ad cost is report-only with unknown funding and never reduces allocation. Available allocation is not cash."}
        </p>
        {!p.isOverhead ? <p className="pb-2">Comparison metadata: Account Default USD delivery report {formatUsd(p.adReportedUsd ?? 0)}; attributed recorded native USD payments {formatUsd(p.adRecordedNativeUsd ?? 0)}. The positive difference is an unverified comparison, not an unpaid bill. Cash top-ups and delivered spend can cover different periods.</p> : null}
        <div className="flex flex-wrap items-center gap-4 py-2">
          <Link href={href + "?tab=commitments"} className="text-emerald-300">
            Review costs
          </Link>
          <Link href={href + "?tab=payments"}>Payments</Link>
          {p.isOverhead ? <Link href={p.isAdvertising ? "/admin/advertising" : "/admin/overhead"} className="text-emerald-300">{p.isAdvertising ? "Advertising ledger" : "Overhead forecast"}</Link> : null}
          {canEditSettings && !p.isOverhead && (
            <Link href={href + "?tab=settings"}>Edit budget</Link>
          )}
          {archiveAction}
        </div>
      </details>
    </article>
  );
}

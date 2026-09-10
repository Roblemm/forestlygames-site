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
  originalDeadline?: string | null;
  actualReleaseDate?: string | null;
  targetDeadline: string | null;
  projectLead: string | null;
  projectBudgetAmount: string | null;
  livePaidUsd: number;
  liveOpenObligationsUsd: number;
  livePlannedUsd: number;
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
      p.projectBudgetAmount === null ? null : Number(p.projectBudgetAmount),
    planned = p.livePlannedUsd ?? 0;
  const remaining =
    budget === null
      ? null
      : (cents(budget) -
          cents(p.livePaidUsd) -
          cents(p.liveOpenObligationsUsd)) /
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
        <dl className="grid max-w-[40rem] grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-5">
          {[
            ["Budget", budget === null ? "Not set" : formatUsd(budget)],
            ["Paid", formatUsd(p.livePaidUsd)],
            [
              "Still owed",
              formatUsd((cents(p.liveOpenObligationsUsd) - cents(planned)) / 100),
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
          ].map(([label, value], i) => (
            <div key={label}>
              <dt className="text-xs text-zinc-400">{label}</dt>
              <dd
                className={
                  "mt-1 text-lg font-semibold tabular-nums " +
                  (i === 4 && remaining !== null && remaining < 0
                    ? "text-red-400"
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
          Remaining allocation includes planned costs. Marketing entries are
          included in this game’s totals; available allocation is not cash.
        </p>
        <div className="flex flex-wrap items-center gap-4 py-2">
          <Link href={href + "?tab=commitments"} className="text-emerald-300">
            Review costs
          </Link>
          <Link href={href + "?tab=payments"}>Payments</Link>
          {canEditSettings && (
            <Link href={href + "?tab=settings"}>Edit budget</Link>
          )}
          {archiveAction}
        </div>
      </details>
    </article>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";

import { GameProjectStatusPill } from "@/components/admin/ProjectPill";
import { StudioBadge } from "@/components/admin/StudioBadge";
import { toNumber } from "@/lib/budget/numbers";
import { formatAdminDate, toIsoTimestamp } from "@/lib/format-admin";
import { formatUsd } from "@/lib/format-money";
import { COLUMN_LABELS, QUICK_ACTIONS } from "@/lib/ops/ui-copy";

export type GameProjectCardData = {
  id: string;
  name: string;
  status: string;
  createdAt: Date | string;
  studioSlug: string;
  studioName: string;
  targetDeadline: string | null;
  projectLead: string | null;
  projectBudgetAmount: string | null;
  livePaidUsd: number;
  liveOpenObligationsUsd: number;
  archivedAt: Date | string | null;
};

type GameProjectCardProps = {
  project: GameProjectCardData;
  onArchive?: () => void;
  archiveAction?: ReactNode;
};

const actionButtonClass =
  "inline-flex h-8 w-[6.75rem] items-center justify-center whitespace-nowrap rounded-md border px-2 text-center text-xs font-medium";

export function GameProjectCard({ project, archiveAction }: GameProjectCardProps) {
  const archived = project.archivedAt != null;
  const budget = project.projectBudgetAmount != null ? toNumber(project.projectBudgetAmount) : null;
  const budgetLeft =
    budget != null ? budget - project.livePaidUsd - project.liveOpenObligationsUsd : null;
  const createdAtIso = toIsoTimestamp(project.createdAt);
  const createdDate = createdAtIso ? formatAdminDate(createdAtIso.slice(0, 10)) : "-";

  return (
    <article
      className={`rounded-xl border p-3 transition sm:p-4 ${
        archived
          ? "border-zinc-800/60 bg-zinc-950/40 opacity-75"
          : "border-zinc-700/50 bg-zinc-900/40 hover:border-zinc-600/60 hover:bg-zinc-900/55"
      }`}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-[16rem] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StudioBadge
                slug={project.studioSlug}
                name={project.studioName}
                href={`/admin/projects?studio=${encodeURIComponent(project.studioSlug)}`}
              />
              {archived ? (
                <span className="rounded border border-zinc-600 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-500">
                  Archived
                </span>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="max-w-full text-base font-semibold leading-snug text-white">{project.name}</h3>
              <GameProjectStatusPill status={project.status} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Link
              href={`/admin/projects/${project.id}`}
              className={`${actionButtonClass} border-emerald-700/55 bg-emerald-950/40 text-emerald-200 hover:border-emerald-500/70`}
            >
              {QUICK_ACTIONS.open}
            </Link>
            <Link
              href={`/admin/projects/${project.id}?tab=payments`}
              className={`${actionButtonClass} border-zinc-600 bg-zinc-900/80 text-zinc-200 hover:border-zinc-500`}
            >
              {QUICK_ACTIONS.recordPayment}
            </Link>
            <Link
              href={`/admin/projects/${project.id}?tab=commitments&action=add`}
              className={`${actionButtonClass} border-zinc-600 bg-zinc-900/80 text-zinc-200 hover:border-zinc-500`}
            >
              {QUICK_ACTIONS.addCost}
            </Link>
            <Link
              href={`/admin/projects/${project.id}?tab=settings`}
              className={`${actionButtonClass} border-zinc-600 bg-zinc-900/80 text-zinc-200 hover:border-zinc-500`}
            >
              {QUICK_ACTIONS.edit}
            </Link>
            {!archived && archiveAction ? archiveAction : null}
          </div>
        </div>

        <dl className="grid gap-x-5 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <dt className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Created</dt>
            <dd className="text-zinc-300">{createdDate}</dd>
          </div>
          <div>
            <dt className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{COLUMN_LABELS.deadline}</dt>
            <dd className="text-zinc-300">{project.targetDeadline ? formatAdminDate(project.targetDeadline) : "-"}</dd>
          </div>
          <div>
            <dt className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{COLUMN_LABELS.lead}</dt>
            <dd className="text-zinc-300">{project.projectLead?.trim() || "-"}</dd>
          </div>
          <div>
            <dt className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{COLUMN_LABELS.paid}</dt>
            <dd className="tabular-nums text-zinc-200">{formatUsd(project.livePaidUsd)}</dd>
          </div>
          <div>
            <dt className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{COLUMN_LABELS.stillOwe}</dt>
            <dd className="tabular-nums text-amber-200/90">{formatUsd(project.liveOpenObligationsUsd)}</dd>
          </div>
          {budgetLeft != null ? (
            <div>
              <dt className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{COLUMN_LABELS.budgetLeft}</dt>
              <dd className={`tabular-nums ${budgetLeft < 0 ? "text-amber-400" : "text-emerald-300/90"}`}>
                {formatUsd(budgetLeft)}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
    </article>
  );
}

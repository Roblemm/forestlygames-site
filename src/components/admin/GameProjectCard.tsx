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
  isOverhead?: boolean;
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
  canEditSettings?: boolean;
};

const actionButtonClass =
  "inline-flex min-h-12 w-[7.5rem] self-stretch items-center justify-center rounded-md border px-3 text-center text-sm font-semibold leading-none";

const actionButtonLabelClass = "block whitespace-normal text-center leading-tight";

type ProjectAttention = {
  label: string;
  tone: "overdue" | "missing-deadline" | "over-budget";
  title: string;
};

function isOpenProjectStatus(status: string): boolean {
  const key = status.trim().toLowerCase();
  return key !== "released" && key !== "cancelled";
}

function projectAttention(project: GameProjectCardData): ProjectAttention[] {
  if (project.isOverhead || project.archivedAt != null || !isOpenProjectStatus(project.status)) return [];
  const budget = project.projectBudgetAmount != null ? toNumber(project.projectBudgetAmount) : null;
  const budgetLeft =
    budget != null ? budget - project.livePaidUsd - project.liveOpenObligationsUsd : null;
  const attention: ProjectAttention[] = [];

  if (budgetLeft != null && budgetLeft < -0.005) {
    attention.push({
      label: "Over budget",
      tone: "over-budget",
      title: `${formatUsd(Math.abs(budgetLeft))} over budget`,
    });
  }

  if (!project.targetDeadline) {
    attention.push({
      label: "Needs deadline",
      tone: "missing-deadline",
      title: "Add a target deadline for this game",
    });
    return attention;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  if (project.targetDeadline < todayIso) {
    attention.push({
      label: "Past due",
      tone: "overdue",
      title: `Deadline passed on ${formatAdminDate(project.targetDeadline)}`,
    });
  }

  return attention;
}

function projectCardTone(archived: boolean, attention: ProjectAttention[]): string {
  if (archived) return "border-zinc-800/60 bg-zinc-950/40 opacity-75";
  if (attention.some((item) => item.tone === "overdue")) {
    return "border-rose-700/70 bg-rose-950/20 hover:border-rose-500/80 hover:bg-rose-950/30";
  }
  if (attention.some((item) => item.tone === "over-budget")) {
    return "border-orange-700/70 bg-orange-950/20 hover:border-orange-500/80 hover:bg-orange-950/30";
  }
  if (attention.some((item) => item.tone === "missing-deadline")) {
    return "border-amber-700/65 bg-amber-950/15 hover:border-amber-500/75 hover:bg-amber-950/25";
  }
  return "border-zinc-700/50 bg-zinc-900/40 hover:border-zinc-600/60 hover:bg-zinc-900/55";
}

function projectAttentionClass(tone: ProjectAttention["tone"]): string {
  if (tone === "overdue") {
    return "border-rose-600/80 bg-rose-950/55 text-rose-100 hover:border-rose-400 hover:bg-rose-900/45";
  }
  if (tone === "over-budget") {
    return "border-orange-600/80 bg-orange-950/55 text-orange-100 hover:border-orange-400 hover:bg-orange-900/40";
  }
  return "border-amber-600/80 bg-amber-950/45 text-amber-100 hover:border-amber-400 hover:bg-amber-900/35";
}

export function GameProjectCard({ project, archiveAction, canEditSettings = true }: GameProjectCardProps) {
  const archived = project.archivedAt != null;
  const attention = projectAttention(project);
  const budget = project.projectBudgetAmount != null ? toNumber(project.projectBudgetAmount) : null;
  const budgetLeft =
    budget != null ? budget - project.livePaidUsd - project.liveOpenObligationsUsd : null;
  const createdAtIso = toIsoTimestamp(project.createdAt);
  const createdDate = createdAtIso ? formatAdminDate(createdAtIso.slice(0, 10)) : "-";

  return (
    <article className={`rounded-xl border p-3 transition sm:p-4 ${projectCardTone(archived, attention)}`}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-stretch justify-between gap-3">
          <div className="min-w-[16rem] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StudioBadge
                slug={project.studioSlug}
                name={project.studioName}
                href={`/admin/projects?studio=${encodeURIComponent(project.studioSlug)}`}
              />
              <GameProjectStatusPill status={project.status} />
              {attention.map((item) => (
                <Link
                  key={item.tone}
                  href={`/admin/projects/${project.id}?tab=${canEditSettings ? "settings" : "overview"}`}
                  title={item.title}
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold transition ${projectAttentionClass(item.tone)}`}
                >
                  {item.label}
                </Link>
              ))}
              {archived ? (
                <span className="rounded border border-zinc-600 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-500">
                  Archived
                </span>
              ) : null}
            </div>
            <h3 className="mt-2 max-w-full text-base font-semibold leading-snug text-white">{project.name}</h3>
          </div>

          <div className="flex flex-wrap items-stretch gap-2 sm:justify-end">
            <Link
              href={`/admin/projects/${project.id}`}
              className={`${actionButtonClass} border-emerald-700/55 bg-emerald-950/40 text-emerald-200 hover:border-emerald-500/70`}
            >
              <span className={actionButtonLabelClass}>{QUICK_ACTIONS.open}</span>
            </Link>
            <Link
              href={`/admin/projects/${project.id}?tab=payments`}
              className={`${actionButtonClass} border-zinc-600 bg-zinc-900/80 text-zinc-200 hover:border-zinc-500`}
            >
              <span className={actionButtonLabelClass}>{QUICK_ACTIONS.recordPayment}</span>
            </Link>
            <Link
              href={`/admin/projects/${project.id}?tab=commitments&action=add`}
              className={`${actionButtonClass} border-zinc-600 bg-zinc-900/80 text-zinc-200 hover:border-zinc-500`}
            >
              <span className={actionButtonLabelClass}>{QUICK_ACTIONS.addCost}</span>
            </Link>
            {canEditSettings ? (
              <Link
                href={`/admin/projects/${project.id}?tab=settings`}
                className={`${actionButtonClass} border-zinc-600 bg-zinc-900/80 text-zinc-200 hover:border-zinc-500`}
              >
                <span className={actionButtonLabelClass}>{QUICK_ACTIONS.edit}</span>
              </Link>
            ) : null}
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

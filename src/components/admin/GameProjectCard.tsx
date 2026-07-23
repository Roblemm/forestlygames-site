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
  "inline-flex min-h-11 min-w-[7.25rem] items-center justify-center rounded-lg border px-4 text-center text-sm font-semibold leading-none";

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

function projectAlertBanner(
  attention: ProjectAttention[],
  project: GameProjectCardData,
  canEditSettings: boolean,
): ReactNode {
  if (attention.length === 0) return null;

  const primary = attention[0]!;
  const href = `/admin/projects/${project.id}?tab=${canEditSettings ? "settings" : "overview"}`;
  const toneClass =
    primary.tone === "overdue"
      ? "border-rose-500/30 bg-rose-950/45 text-rose-100"
      : primary.tone === "over-budget"
        ? "border-orange-500/30 bg-orange-950/45 text-orange-100"
        : "border-amber-500/30 bg-amber-950/40 text-amber-100";
  const icon = primary.tone === "overdue" ? "!" : primary.tone === "over-budget" ? "$" : "i";

  return (
    <Link
      href={href}
      className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition hover:border-white/20 ${toneClass}`}
      title={primary.title}
    >
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-current/30 text-[11px] font-bold">
        {icon}
      </span>
      <span className="font-medium">{primary.title}</span>
    </Link>
  );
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
    <article className={`rounded-2xl border p-4 transition sm:p-5 ${projectCardTone(archived, attention)}`}>
      <div className="space-y-4">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(15rem,0.8fr)_minmax(16rem,0.95fr)] xl:items-start">
          <div className="min-w-0">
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
            <h3 className="mt-3 max-w-full text-xl font-semibold leading-tight text-white">{project.name}</h3>
            {projectAlertBanner(attention, project, canEditSettings)}
          </div>

          <div className="grid gap-3 rounded-xl border border-white/6 bg-black/10 p-3 sm:grid-cols-2 xl:grid-cols-1">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                {COLUMN_LABELS.deadline}
              </p>
              <p className="mt-1 text-sm font-medium text-zinc-100">
                {project.targetDeadline ? formatAdminDate(project.targetDeadline) : "No deadline yet"}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                {COLUMN_LABELS.lead}
              </p>
              <p className="mt-1 text-sm font-medium text-zinc-100">{project.projectLead?.trim() || "Unassigned"}</p>
            </div>
            <div className="sm:col-span-2 xl:col-span-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Created</p>
              <p className="mt-1 text-sm text-zinc-400">{createdDate}</p>
            </div>
          </div>

          <div className="rounded-xl border border-white/6 bg-black/10 p-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                  {COLUMN_LABELS.paid}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-100">
                  {formatUsd(project.livePaidUsd)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                  {COLUMN_LABELS.stillOwe}
                </p>
                <p className="mt-1 text-lg font-semibold tabular-nums text-amber-200">
                  {formatUsd(project.liveOpenObligationsUsd)}
                </p>
              </div>
              {budgetLeft != null ? (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                    {COLUMN_LABELS.budgetLeft}
                  </p>
                  <p className={`mt-1 text-lg font-semibold tabular-nums ${budgetLeft < 0 ? "text-orange-300" : "text-emerald-300"}`}>
                    {formatUsd(budgetLeft)}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-white/6 pt-4">
          <Link
            href={`/admin/projects/${project.id}`}
            className={`${actionButtonClass} border-emerald-700/55 bg-emerald-950/40 text-emerald-200 hover:border-emerald-500/70`}
          >
            <span className={actionButtonLabelClass}>{QUICK_ACTIONS.open}</span>
          </Link>
          <details className="group relative">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center justify-center rounded-lg border border-zinc-700 bg-zinc-950/70 px-4 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white [&::-webkit-details-marker]:hidden">
              More
            </summary>
            <div className="absolute left-0 top-[calc(100%+0.6rem)] z-20 min-w-[12rem] rounded-xl border border-zinc-700/80 bg-zinc-950/95 p-2 shadow-2xl shadow-black/40 backdrop-blur">
              <div className="flex flex-col gap-1">
                <Link
                  href={`/admin/projects/${project.id}?tab=payments`}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.06] hover:text-white"
                >
                  {QUICK_ACTIONS.recordPayment}
                </Link>
                <Link
                  href={`/admin/projects/${project.id}?tab=commitments&action=add`}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.06] hover:text-white"
                >
                  {QUICK_ACTIONS.addCost}
                </Link>
                {canEditSettings ? (
                  <Link
                    href={`/admin/projects/${project.id}?tab=settings`}
                    className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-200 transition hover:bg-white/[0.06] hover:text-white"
                  >
                    {QUICK_ACTIONS.edit}
                  </Link>
                ) : null}
                {!archived && archiveAction ? archiveAction : null}
              </div>
            </div>
          </details>
        </div>
      </div>
    </article>
  );
}

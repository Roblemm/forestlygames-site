import { formatNativeMoney } from "@/lib/format-money";
import { projectStatusSortKey } from "../../lib/ops/project-status";

export const BUDGET_COMMAND_NAMES = [
  "pay",
  "hire",
  "commitments",
  "commitment",
  "pending",
  "paid",
  "project",
  "projects",
  "view",
  "budget",
  "resources",
  "reviews",
  "onboard",
  "begin-agreement",
  "initiate",
  "add-here",
  "remove-here",
  "ops",
] as const;

export type BudgetCommandName = (typeof BUDGET_COMMAND_NAMES)[number];

export type DiscordBudgetProject = {
  id: string;
  name: string;
  status: string;
  isOverhead: boolean;
  createdAt: Date | string;
  studioSlug: string;
  studioName: string;
  targetDeadline: string | null;
  budget: number;
  paid: number;
  openCommitments: number;
  pendingPayments: number;
  remaining: number;
};

export type DiscordProjectPage = {
  page: number;
  pageSize: number;
  totalPages: number;
  totalItems: number;
  hasPrev: boolean;
  hasNext: boolean;
  items: DiscordBudgetProject[];
};

export type DiscordPendingPayment = {
  id: string;
  projectName: string;
  personLabel: string;
  amount: number;
  status: string;
  paidAt: Date | string;
  method: string | null;
};

export type DiscordPendingPaymentSummary = {
  count: number;
  total: number;
  rows: DiscordPendingPayment[];
};

export type DiscordCommitmentListItem = {
  currency?: string;
  id: string;
  publicCode: string | null;
  projectName: string;
  personLabel: string;
  amount: number;
  paid: number;
  pending: number;
  remaining: number;
  status: string;
  agreementNeedsReview: boolean;
  dueDate: Date | string | null;
};


function projectCreatedTime(project: Pick<DiscordBudgetProject, "createdAt">): number {
  const createdAt = project.createdAt instanceof Date ? project.createdAt : new Date(project.createdAt);
  const time = createdAt.getTime();
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
}

export function compareDiscordProjects(a: DiscordBudgetProject, b: DiscordBudgetProject): number {
  const statusDiff = projectStatusSortKey(a.status) - projectStatusSortKey(b.status);
  if (statusDiff !== 0) return statusDiff;

  const createdDiff = projectCreatedTime(b) - projectCreatedTime(a);
  if (createdDiff !== 0) return createdDiff;

  return a.name.localeCompare(b.name);
}

export function sortDiscordProjects(projects: DiscordBudgetProject[]): DiscordBudgetProject[] {
  return [...projects].sort(compareDiscordProjects);
}

export function sortProjectsByAdminOrder<T extends { id: string }>(projects: T[], orderedProjectIds: string[]): T[] {
  const rank = new Map(orderedProjectIds.map((id, index) => [id, index]));
  return [...projects].sort((a, b) => (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER));
}

export function formatDiscordProjectLabel(project: Pick<DiscordBudgetProject, "name" | "isOverhead">): string {
  return project.isOverhead ? `${project.name} (Overhead)` : project.name;
}

export function paginateDiscordProjects(
  projects: DiscordBudgetProject[],
  page: number,
  pageSize: number,
): DiscordProjectPage {
  const safePageSize = Math.max(1, Math.trunc(pageSize));
  const totalItems = projects.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const safePage = Math.min(Math.max(Math.trunc(page), 0), totalPages - 1);
  const start = safePage * safePageSize;
  const items = projects.slice(start, start + safePageSize);

  return {
    page: safePage,
    pageSize: safePageSize,
    totalPages,
    totalItems,
    hasPrev: safePage > 0,
    hasNext: safePage < totalPages - 1,
    items,
  };
}

export function summarizePendingPayments(rows: DiscordPendingPayment[]): DiscordPendingPaymentSummary {
  const pending = rows.filter((row) => row.status === "Pending");
  return {
    count: pending.length,
    total: pending.reduce((sum, row) => sum + row.amount, 0),
    rows: pending,
  };
}

export function formatCommitmentListItem(item: DiscordCommitmentListItem): string {
  const review = item.agreementNeedsReview ? "Needs review" : "Review done";
  const totals = `Paid ${formatNativeMoney(item.paid, item.currency)} - Pending ${formatNativeMoney(item.pending, item.currency)} - Left ${formatNativeMoney(item.remaining, item.currency)} - ${review}`;
  const projectPrefix = item.projectName.trim() ? `${item.projectName} - ` : "";
  return [
    `**${item.status}** - **${formatNativeMoney(item.amount, item.currency)}**`,
    item.personLabel,
    `${projectPrefix}${totals}`,
  ].join("\n");
}

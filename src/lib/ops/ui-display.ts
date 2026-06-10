import {
  COMMITMENT_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  QUICK_ACTIONS,
} from "@/lib/ops/ui-copy";
import {
  commitmentStatusAllowsPay,
  isCommitmentOverdue,
  parseCommitmentStatus,
  type CommitmentStatus,
} from "@/lib/budget/commitment-status";
import { parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";
import { formatAdminDate } from "@/lib/format-admin";
import { formatUsd, moneyToNumber } from "@/lib/format-money";

export function commitmentStatusLabel(status: string): string {
  const parsed = parseCommitmentStatus(status);
  return COMMITMENT_STATUS_LABELS[parsed] ?? status.trim();
}

export function projectStatusLabel(status: string): string {
  const key = status.trim().toLowerCase();
  return PROJECT_STATUS_LABELS[key] ?? status.trim();
}

export function formatStillOwe(amount: number): string {
  if (amount <= 0.005) return "—";
  return formatUsd(amount);
}

export function commitmentStatusOptionsForSelect(): { value: CommitmentStatus; label: string }[] {
  return (["PLANNED", "APPROVED", "CANCELLED"] as const).map((value) => ({
    value,
    label: COMMITMENT_STATUS_LABELS[value],
  }));
}

export type NextActionItem = {
  emoji: string;
  message: string;
  ctaLabel?: string;
  ctaHref?: string;
  onCta?: () => void;
};

type CommitmentRowInput = {
  commitment: {
    id: string;
    personLabel: string;
    amount: string;
    dueDate: string | null;
    status: string;
    agreementNeedsReview: boolean;
  };
  paid: number;
};

export function buildProjectNextActions(
  rows: CommitmentRowInput[],
  opts?: { onPay?: (row: CommitmentRowInput) => void; onOpenMoneyOwed?: () => void },
): NextActionItem[] {
  const items: NextActionItem[] = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const row of rows) {
    const st = parseCommitmentStatus(row.commitment.status);
    if (st === "PAID" || st === "CANCELLED") continue;
    const person = parseCommitmentPersonSlot(row.commitment.personLabel).displayPrimary;
    if (row.commitment.agreementNeedsReview) {
      items.push({
        emoji: "⚠️",
        message: `${person} needs agreement review`,
        ctaLabel: "Review",
        onCta: opts?.onOpenMoneyOwed,
      });
    }
    const remaining = Math.max(moneyToNumber(row.commitment.amount) - row.paid, 0);
    if (remaining <= 0.005) continue;
    if (isCommitmentOverdue(row.commitment.dueDate, row.commitment.status)) {
      items.push({
        emoji: "📅",
        message: `${person} payment overdue`,
        ctaLabel: commitmentStatusAllowsPay(st) ? QUICK_ACTIONS.recordPayment : undefined,
        onCta: commitmentStatusAllowsPay(st) ? () => opts?.onPay?.(row) : undefined,
      });
    } else if (row.commitment.dueDate && row.commitment.dueDate >= today) {
      items.push({
        emoji: "📅",
        message: `${person} due ${formatAdminDate(row.commitment.dueDate)}`,
        ctaLabel: commitmentStatusAllowsPay(st) ? QUICK_ACTIONS.recordPayment : "Planned — not ready to pay",
        onCta: commitmentStatusAllowsPay(st) ? () => opts?.onPay?.(row) : undefined,
      });
    }
  }

  if (items.length === 0) {
    const hasOpen = rows.some((r) => {
      const st = parseCommitmentStatus(r.commitment.status);
      if (st !== "APPROVED" && st !== "PLANNED") return false;
      return moneyToNumber(r.commitment.amount) - r.paid > 0.005;
    });
    if (!hasOpen) {
      items.push({ emoji: "✅", message: "No open payments" });
    }
  }

  return items.slice(0, 4);
}

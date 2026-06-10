import { parseCommitmentStatus, type CommitmentStatus } from "@/lib/budget/commitment-status";
import { commitmentStatusLabel } from "@/lib/ops/ui-display";

const STYLES: Record<CommitmentStatus, string> = {
  PLANNED: "border-amber-600/50 bg-amber-950/60 text-amber-100",
  /** Cleared to pay — readable mid green (stands out in the grid). */
  APPROVED: "border-emerald-500/55 bg-emerald-800/55 text-emerald-50",
  /** Completed payout — deep forest so it is not confused with APPROVED at a glance. */
  PAID: "border-green-950 bg-green-950/95 text-green-400 ring-1 ring-inset ring-green-800/80",
  CANCELLED: "border-zinc-600 bg-zinc-900/80 text-zinc-400 line-through decoration-zinc-500",
};

export function CommitmentStatusPill({ status }: { status: string }) {
  const s = parseCommitmentStatus(status);
  const cls = STYLES[s] ?? "border-zinc-600 bg-zinc-900 text-zinc-300";
  return (
    <span className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${cls}`}>
      {commitmentStatusLabel(status)}
    </span>
  );
}

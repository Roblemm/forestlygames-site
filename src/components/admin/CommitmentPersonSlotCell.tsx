import { parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";

export function CommitmentOpenRoleBadge() {
  return (
    <span className="inline-flex shrink-0 items-center rounded border border-sky-500/50 bg-sky-950/55 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-100">
      Open
    </span>
  );
}

export function CommitmentBudgetLineBadge() {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded border border-zinc-600/80 bg-zinc-800/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400"
      title="Budgeted line — not tied to a named person"
    >
      Budget
    </span>
  );
}

/** Person / slot column: primary label plus Open or Budget when applicable. */
export function CommitmentPersonSlotCell({ personLabel }: { personLabel: string }) {
  const p = parseCommitmentPersonSlot(personLabel);
  return (
    <div className="min-w-0 align-top">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
        <span className="min-w-0 max-w-full truncate leading-snug text-zinc-200" title={personLabel}>
          {p.displayPrimary}
        </span>
        {p.kind === "open_role" ? <CommitmentOpenRoleBadge /> : null}
        {p.kind === "budget_line" ? <CommitmentBudgetLineBadge /> : null}
      </div>
    </div>
  );
}

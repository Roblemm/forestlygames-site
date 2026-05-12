/** Commitment lifecycle statuses used in the admin. */
export const COMMITMENT_STATUSES = ["APPROVED", "PLANNED", "PAID", "CANCELLED"] as const;
export type CommitmentStatus = (typeof COMMITMENT_STATUSES)[number];

/** Statuses on quick-edit / new commitment forms (PAID is set automatically from payments). */
export const COMMITMENT_STATUSES_WITHOUT_PAID = COMMITMENT_STATUSES.filter((s) => s !== "PAID");

export function isCommitmentStatus(value: string): value is CommitmentStatus {
  return (COMMITMENT_STATUSES as readonly string[]).includes(value);
}

export function parseCommitmentStatus(raw: string): CommitmentStatus {
  const u = raw.trim().toUpperCase();
  if (isCommitmentStatus(u)) return u;
  if (u === "FULFILLED" || u === "PAID") return "PAID";
  if (u === "CANCELLED" || u === "CANCELED") return "CANCELLED";
  if (u === "OPEN") return "APPROVED";
  return "APPROVED";
}

/** Counts toward “pipeline” / open obligations on the projects list. */
export function isPipelineCommitmentStatus(status: string): boolean {
  const s = status.trim().toUpperCase();
  return s === "APPROVED" || s === "PLANNED";
}

/** Still owed for due-soon reminders (not paid, not cancelled). */
export function isActiveObligationStatus(status: string): boolean {
  return isPipelineCommitmentStatus(status);
}

/** Only APPROVED lines may record new payments from admin Pay actions (not PLANNED / PAID / CANCELLED). */
export function commitmentStatusAllowsPay(status: string): boolean {
  return parseCommitmentStatus(status) === "APPROVED";
}

/**
 * True when the commitment has a calendar due date strictly before today (local date)
 * and still counts as an open obligation (APPROVED / PLANNED).
 */
export function isCommitmentOverdue(dueDate: string | null | undefined, status: string): boolean {
  if (dueDate == null || dueDate === "") return false;
  if (!isActiveObligationStatus(status)) return false;
  const day = String(dueDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const today = `${y}-${m}-${d}`;
  return day < today;
}

/** Flat row shape for default “unpaid first” ordering (commitments grid, project workspace). */
export type CommitmentOpenFirstSortRow = {
  status: string;
  dueDate: string | null | undefined;
  personLabel: string;
};

/**
 * Unpaid (APPROVED / PLANNED) first; within that, overdue before not; then earliest due;
 * then PAID; then CANCELLED. Tie-break: person label.
 */
export function compareCommitmentsOpenFirst(a: CommitmentOpenFirstSortRow, b: CommitmentOpenFirstSortRow): number {
  const sa = parseCommitmentStatus(a.status);
  const sb = parseCommitmentStatus(b.status);

  const bucket = (s: CommitmentStatus) => {
    if (s === "APPROVED" || s === "PLANNED") return 0;
    if (s === "PAID") return 1;
    return 2;
  };
  const ba = bucket(sa);
  const bb = bucket(sb);
  if (ba !== bb) return ba - bb;

  if (ba === 0) {
    const oa = isCommitmentOverdue(a.dueDate, sa) ? 0 : 1;
    const ob = isCommitmentOverdue(b.dueDate, sb) ? 0 : 1;
    if (oa !== ob) return oa - ob;
    const da = a.dueDate ?? "9999-12-31";
    const db = b.dueDate ?? "9999-12-31";
    const dc = String(da).localeCompare(String(db));
    if (dc !== 0) return dc;
  }

  return a.personLabel.localeCompare(b.personLabel);
}

/** Sort for project workspace: open obligations first (overdue before not), then due date, then PAID, then CANCELLED. */
export function compareWorkspaceCommitmentRows(
  a: { commitment: { status: string; dueDate: string | null; personLabel: string } },
  b: { commitment: { status: string; dueDate: string | null; personLabel: string } },
): number {
  return compareCommitmentsOpenFirst(
    { status: a.commitment.status, dueDate: a.commitment.dueDate, personLabel: a.commitment.personLabel },
    { status: b.commitment.status, dueDate: b.commitment.dueDate, personLabel: b.commitment.personLabel },
  );
}

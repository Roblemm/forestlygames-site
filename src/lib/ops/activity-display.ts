import { formatAdminDate } from "@/lib/format-admin";
import { formatUsd, moneyToNumber } from "@/lib/format-money";
import type { AdminActivityLogRow } from "@/lib/ops/admin-activity";

export type ProjectChangeDisplayOpts = {
  beforeStudioName?: string | null;
  afterStudioName?: string | null;
};

type TrackedField =
  | "name"
  | "status"
  | "startDate"
  | "targetDeadline"
  | "actualReleaseDate"
  | "projectLead"
  | "priority"
  | "notes"
  | "internalNotes"
  | "lastUpdate"
  | "projectBudgetAmount"
  | "fundingSourceId"
  | "owningStudioId";

function fieldChanged(before: Record<string, unknown>, after: Record<string, unknown>, key: TrackedField): boolean {
  return JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null);
}

function formatDateField(value: unknown): string {
  if (value == null || value === "") return "none";
  return formatAdminDate(String(value).slice(0, 10));
}

function formatTextField(value: unknown): string {
  if (value == null || value === "") return "none";
  const s = String(value).trim();
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
}

function describeBudgetChange(
  before: unknown,
  after: unknown,
  projectName?: string | null,
): string {
  const b = moneyToNumber(before as string | null);
  const a = moneyToNumber(after as string | null);
  const target = projectName ? ` of ${projectName}` : "";

  if ((before == null || before === "") && after != null && after !== "") {
    return `Set the budget${target} to ${formatUsd(a)}.`;
  }
  if ((after == null || after === "") && before != null && before !== "") {
    return `Cleared the budget${target} (was ${formatUsd(b)}).`;
  }
  if (a > b) {
    return `Increased the budget${target} from ${formatUsd(b)} to ${formatUsd(a)} (+${formatUsd(a - b)}).`;
  }
  return `Decreased the budget${target} from ${formatUsd(b)} to ${formatUsd(a)} (−${formatUsd(b - a)}).`;
}

/** Build human-readable sentences for project field diffs. */
export function describeProjectFieldChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  projectName?: string | null,
  opts?: ProjectChangeDisplayOpts,
): string[] {
  const sentences: string[] = [];
  const label = projectName ?? (typeof after.name === "string" ? after.name : typeof before.name === "string" ? before.name : null);

  if (fieldChanged(before, after, "name")) {
    sentences.push(
      `Renamed project from "${formatTextField(before.name)}" to "${formatTextField(after.name)}".`,
    );
  }
  if (fieldChanged(before, after, "status")) {
    const target = label ? ` of ${label}` : "";
    sentences.push(
      `Changed the status${target} from ${formatTextField(before.status)} to ${formatTextField(after.status)}.`,
    );
  }
  if (fieldChanged(before, after, "projectBudgetAmount")) {
    sentences.push(describeBudgetChange(before.projectBudgetAmount, after.projectBudgetAmount, label));
  }
  if (fieldChanged(before, after, "startDate")) {
    const target = label ? ` for ${label}` : "";
    sentences.push(
      `Changed the start date${target} from ${formatDateField(before.startDate)} to ${formatDateField(after.startDate)}.`,
    );
  }
  if (fieldChanged(before, after, "targetDeadline")) {
    const target = label ? ` for ${label}` : "";
    sentences.push(
      `Changed the target deadline${target} from ${formatDateField(before.targetDeadline)} to ${formatDateField(after.targetDeadline)}.`,
    );
  }
  if (fieldChanged(before, after, "actualReleaseDate")) {
    const target = label ? ` for ${label}` : "";
    sentences.push(
      `Changed the release date${target} from ${formatDateField(before.actualReleaseDate)} to ${formatDateField(after.actualReleaseDate)}.`,
    );
  }
  if (fieldChanged(before, after, "projectLead")) {
    const target = label ? ` on ${label}` : "";
    sentences.push(
      `Changed the project lead${target} from ${formatTextField(before.projectLead)} to ${formatTextField(after.projectLead)}.`,
    );
  }
  if (fieldChanged(before, after, "priority")) {
    const target = label ? ` for ${label}` : "";
    sentences.push(
      `Changed the priority${target} from ${formatTextField(before.priority)} to ${formatTextField(after.priority)}.`,
    );
  }
  if (fieldChanged(before, after, "fundingSourceId")) {
    const target = label ? ` on ${label}` : "";
    sentences.push(`Changed the funding source${target}.`);
  }
  if (fieldChanged(before, after, "owningStudioId")) {
    const fromName = opts?.beforeStudioName ?? "another studio";
    const toName = opts?.afterStudioName ?? "another studio";
    const target = label ? ` ${label}` : "project";
    sentences.push(`Moved ${target} from ${fromName} to ${toName}.`);
  }
  if (fieldChanged(before, after, "notes")) {
    const target = label ? ` on ${label}` : "";
    sentences.push(`Updated project notes${target}.`);
  }
  if (fieldChanged(before, after, "internalNotes")) {
    const target = label ? ` on ${label}` : "";
    sentences.push(`Updated internal notes${target}.`);
  }
  if (fieldChanged(before, after, "lastUpdate")) {
    const target = label ? ` on ${label}` : "";
    sentences.push(`Updated the last-update field${target}.`);
  }

  return sentences;
}

export function summarizeProjectChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  projectName?: string | null,
  opts?: ProjectChangeDisplayOpts,
): string {
  const sentences = describeProjectFieldChanges(before, after, projectName, opts);
  if (sentences.length === 0) {
    return projectName ? `Updated ${projectName}.` : "Updated project.";
  }
  return sentences.join(" ");
}

const TRACKED_COMMITMENT_FIELDS = [
  "personLabel",
  "amount",
  "currency",
  "dueDate",
  "status",
  "agreementNeedsReview",
  "notes",
  "projectId",
] as const;

type TrackedCommitmentField = (typeof TRACKED_COMMITMENT_FIELDS)[number];

export function commitmentSnapshotForActivity(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of TRACKED_COMMITMENT_FIELDS) {
    if (key in row) out[key] = row[key] ?? null;
  }
  return out;
}

function commitmentFieldChanged(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  key: TrackedCommitmentField,
): boolean {
  return JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null);
}

function commitmentDisplayLabel(before: Record<string, unknown>, after: Record<string, unknown>): string {
  const label = after.personLabel ?? before.personLabel;
  return typeof label === "string" && label.trim() ? label.trim() : "commitment";
}

function describeCommitmentAmountChange(
  before: unknown,
  after: unknown,
  label: string,
): string {
  const b = moneyToNumber(before as string | null);
  const a = moneyToNumber(after as string | null);
  if (a > b) {
    return `Increased the amount for ${label} from ${formatUsd(b)} to ${formatUsd(a)} (+${formatUsd(a - b)}).`;
  }
  return `Decreased the amount for ${label} from ${formatUsd(b)} to ${formatUsd(a)} (−${formatUsd(b - a)}).`;
}

export function describeCommitmentFieldChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  opts?: { beforeProjectName?: string | null; afterProjectName?: string | null },
): string[] {
  const sentences: string[] = [];
  const label = commitmentDisplayLabel(before, after);

  if (commitmentFieldChanged(before, after, "personLabel")) {
    sentences.push(
      `Renamed commitment from "${formatTextField(before.personLabel)}" to "${formatTextField(after.personLabel)}".`,
    );
  }
  if (commitmentFieldChanged(before, after, "amount")) {
    sentences.push(describeCommitmentAmountChange(before.amount, after.amount, label));
  }
  if (commitmentFieldChanged(before, after, "status")) {
    sentences.push(
      `Changed status for ${label} from ${formatTextField(before.status)} to ${formatTextField(after.status)}.`,
    );
  }
  if (commitmentFieldChanged(before, after, "dueDate")) {
    sentences.push(
      `Changed due date for ${label} from ${formatDateField(before.dueDate)} to ${formatDateField(after.dueDate)}.`,
    );
  }
  if (commitmentFieldChanged(before, after, "currency")) {
    sentences.push(
      `Changed currency for ${label} from ${formatTextField(before.currency)} to ${formatTextField(after.currency)}.`,
    );
  }
  if (commitmentFieldChanged(before, after, "agreementNeedsReview")) {
    const flagged = Boolean(after.agreementNeedsReview);
    sentences.push(
      flagged
        ? `Flagged agreement review for ${label}.`
        : `Cleared agreement review flag for ${label}.`,
    );
  }
  if (commitmentFieldChanged(before, after, "notes")) {
    sentences.push(`Updated notes on commitment ${label}.`);
  }
  if (commitmentFieldChanged(before, after, "projectId")) {
    const fromName = opts?.beforeProjectName ?? "another project";
    const toName = opts?.afterProjectName ?? "another project";
    sentences.push(`Moved commitment ${label} from ${fromName} to ${toName}.`);
  }

  return sentences;
}

export function summarizeCommitmentChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  opts?: { beforeProjectName?: string | null; afterProjectName?: string | null },
): string {
  const sentences = describeCommitmentFieldChanges(before, after, opts);
  const label = commitmentDisplayLabel(before, after);
  if (sentences.length === 0) {
    return `Updated commitment for ${label} (no tracked fields changed).`;
  }
  return sentences.join(" ");
}

export function describeCommitmentCreated(after: Record<string, unknown>): string {
  const label = formatTextField(after.personLabel);
  const amount = formatUsd(moneyToNumber(after.amount as string | null));
  const parts = [`Added commitment for ${label} (${amount})`];
  if (after.status) parts.push(`status ${formatTextField(after.status)}`);
  if (after.dueDate) parts.push(`due ${formatDateField(after.dueDate)}`);
  if (after.currency && String(after.currency).toUpperCase() !== "USD") {
    parts.push(`currency ${formatTextField(after.currency)}`);
  }
  if (after.agreementNeedsReview) parts.push("agreement flagged for review");
  return `${parts.join(", ")}.`;
}

const TRACKED_PAYMENT_FIELDS = ["amount", "paidAt", "method", "reference", "notes", "status"] as const;

type TrackedPaymentField = (typeof TRACKED_PAYMENT_FIELDS)[number];

export function paymentSnapshotForActivity(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of TRACKED_PAYMENT_FIELDS) {
    if (key in row) {
      const v = row[key];
      if (key === "paidAt" && v instanceof Date) {
        out[key] = v.toISOString();
      } else {
        out[key] = v ?? null;
      }
    }
  }
  return out;
}

function paymentFieldChanged(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  key: TrackedPaymentField,
): boolean {
  return JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null);
}

function formatPaidAtField(value: unknown): string {
  if (value == null || value === "") return "none";
  const iso = String(value);
  return formatAdminDate(iso.slice(0, 10));
}

export function describePaymentFieldChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  personLabel: string,
): string[] {
  const sentences: string[] = [];
  const label = personLabel.trim() || "commitment";

  if (paymentFieldChanged(before, after, "amount")) {
    const b = moneyToNumber(before.amount as string | null);
    const a = moneyToNumber(after.amount as string | null);
    if (a > b) {
      sentences.push(
        `Increased payment for ${label} from ${formatUsd(b)} to ${formatUsd(a)} (+${formatUsd(a - b)}).`,
      );
    } else {
      sentences.push(
        `Decreased payment for ${label} from ${formatUsd(b)} to ${formatUsd(a)} (−${formatUsd(b - a)}).`,
      );
    }
  }
  if (paymentFieldChanged(before, after, "paidAt")) {
    sentences.push(
      `Changed payment date for ${label} from ${formatPaidAtField(before.paidAt)} to ${formatPaidAtField(after.paidAt)}.`,
    );
  }
  if (paymentFieldChanged(before, after, "method")) {
    sentences.push(
      `Changed payment method for ${label} from ${formatTextField(before.method)} to ${formatTextField(after.method)}.`,
    );
  }
  if (paymentFieldChanged(before, after, "reference")) {
    sentences.push(
      `Changed payment reference for ${label} from ${formatTextField(before.reference)} to ${formatTextField(after.reference)}.`,
    );
  }
  if (paymentFieldChanged(before, after, "notes")) {
    sentences.push(`Updated payment notes for ${label}.`);
  }
  if (paymentFieldChanged(before, after, "status")) {
    const statusFrom = formatTextField(before.status);
    const statusTo = formatTextField(after.status);
    sentences.push(`Changed payment status for ${label} from ${statusFrom} to ${statusTo}.`);
  }

  return sentences;
}

export function summarizePaymentChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  personLabel: string,
): string {
  const sentences = describePaymentFieldChanges(before, after, personLabel);
  if (sentences.length === 0) {
    return `Updated payment for ${personLabel || "commitment"} (no tracked fields changed).`;
  }
  return sentences.join(" ");
}

export function describePaymentRecorded(
  after: Record<string, unknown>,
  personLabel: string,
): string {
  const label = personLabel.trim() || "commitment";
  const amount = formatUsd(moneyToNumber(after.amount as string | null));
  const method = after.method ? String(after.method).trim() : "";
  const paidAt = formatPaidAtField(after.paidAt);
  const parts = [`Recorded payment of ${amount} for ${label}`];
  if (method) parts.push(`via ${method}`);
  if (paidAt !== "none") parts.push(`on ${paidAt}`);
  return `${parts.join(" ")}.`;
}

type ActivityEntryLike = Pick<
  AdminActivityLogRow,
  "eventType" | "summary" | "projectName" | "before" | "after" | "metadata"
>;

/** Rich, human-readable line for the activity feed (uses stored diffs when available). */
export function describeAdminActivityEntry(entry: ActivityEntryLike): string {
  const projectName = entry.projectName?.trim() || null;
  const before = entry.before ?? undefined;
  const after = entry.after ?? undefined;

  if (entry.eventType === "project_updated" && before && after) {
    const described = describeProjectFieldChanges(before, after, projectName, {
      beforeStudioName:
        typeof entry.metadata?.beforeStudioName === "string" ? entry.metadata.beforeStudioName : null,
      afterStudioName:
        typeof entry.metadata?.afterStudioName === "string" ? entry.metadata.afterStudioName : null,
    });
    if (described.length > 0) return described.join(" ");
  }

  if (entry.eventType === "note_updated" && before && after) {
    const described = describeProjectFieldChanges(before, after, projectName);
    const noteChanges = described.filter(
      (s) => s.includes("notes") || s.includes("last-update"),
    );
    if (noteChanges.length > 0) return noteChanges.join(" ");
  }

  if (entry.eventType === "note_updated") {
    return projectName ? `Updated notes on ${projectName}.` : entry.summary;
  }

  if (entry.eventType === "project_created") {
    return projectName ? `Created project ${projectName}.` : entry.summary;
  }

  if (entry.eventType === "archived") {
    return projectName ? `Archived ${projectName}.` : entry.summary;
  }

  if (entry.eventType === "unarchived") {
    return projectName ? `Restored ${projectName} from archive.` : entry.summary;
  }

  if (entry.eventType === "deleted") {
    return projectName ? `Deleted project ${projectName}.` : entry.summary;
  }

  if (
    (entry.eventType === "commitment_updated" || entry.eventType === "commitment_status_changed") &&
    before &&
    after
  ) {
    const described = describeCommitmentFieldChanges(before, after, {
      beforeProjectName:
        typeof entry.metadata?.beforeProjectName === "string" ? entry.metadata.beforeProjectName : null,
      afterProjectName:
        typeof entry.metadata?.afterProjectName === "string" ? entry.metadata.afterProjectName : null,
    });
    if (described.length > 0) return described.join(" ");
  }

  if (entry.eventType === "commitment_added" && after) {
    return describeCommitmentCreated(after);
  }

  if (entry.eventType === "commitment_added" && entry.metadata) {
    const person = entry.metadata.personLabel;
    const amount = entry.metadata.amount;
    const amt =
      typeof amount === "string" || typeof amount === "number"
        ? formatUsd(moneyToNumber(String(amount)))
        : null;
    if (typeof person === "string" && amt) {
      const on = projectName ? ` on ${projectName}` : "";
      return `Added commitment for ${person} (${amt})${on}.`;
    }
  }

  if (entry.eventType === "payment_recorded" && after) {
    const person =
      typeof entry.metadata?.personLabel === "string"
        ? entry.metadata.personLabel
        : typeof after.personLabel === "string"
          ? after.personLabel
          : "commitment";
    return describePaymentRecorded(after, person);
  }

  if (entry.eventType === "payment_updated" && before && after) {
    const person =
      typeof entry.metadata?.personLabel === "string"
        ? entry.metadata.personLabel
        : "commitment";
    const described = describePaymentFieldChanges(before, after, person);
    if (described.length > 0) return described.join(" ");
  }

  if (entry.eventType === "payment_deleted" && before) {
    const person =
      typeof entry.metadata?.personLabel === "string"
        ? entry.metadata.personLabel
        : "commitment";
    const amount = formatUsd(moneyToNumber(before.amount as string | null));
    const method = before.method ? String(before.method).trim() : "";
    const parts = [`Removed payment of ${amount} for ${person}`];
    if (method) parts.push(`(${method})`);
    return `${parts.join(" ")}.`;
  }

  if (entry.eventType === "payment_recorded" || entry.eventType === "payment_updated" || entry.eventType === "payment_deleted") {
    const on = projectName ? ` on ${projectName}` : "";
    if (!entry.summary.endsWith(".") && on) return `${entry.summary}${on}.`;
    if (!entry.summary.endsWith(".")) return `${entry.summary}.`;
  }

  if (entry.eventType === "gmg_cap_updated" && before && after) {
    const b = before.cap;
    const a = after.cap;
    if (b != null && a != null) {
      return `Changed the PartnerStudio cap from ${formatUsd(moneyToNumber(String(b)))} to ${formatUsd(moneyToNumber(String(a)))}.`;
    }
  }

  if (entry.eventType === "coffee_paid_source_updated" && before && after) {
    const b = String(before.accountName ?? "");
    const a = String(after.accountName ?? "");
    if (!b) return `Set the demo-fund paid source account to "${a}".`;
    return `Changed the demo-fund paid source account from "${b}" to "${a}".`;
  }

  if (!entry.summary.endsWith(".")) return `${entry.summary}.`;
  return entry.summary;
}

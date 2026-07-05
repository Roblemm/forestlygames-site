/**
 * Commitments store one `person_label` string, often `Person · Role` or `OPEN · Role`
 * for open slots, or a single budget line name. Parse and compose without a DB migration.
 */

export type CommitmentLabelKind = "person_slot" | "open_role" | "budget_line";

export type ParsedCommitmentPersonSlot = {
  kind: CommitmentLabelKind;
  /** Named person when known; null for open role or pure budget line. */
  person: string | null;
  /** Role, slot, or budget line label. */
  slot: string | null;
  /** Main table title. */
  displayPrimary: string;
  /** When true, do not show a second line with the raw import string. */
  suppressRawSubtext: boolean;
};

function isPlaceholderPerson(s: string): boolean {
  const t = s.trim();
  if (!t) return true;
  const compact = t.replace(/\s/g, "");
  return (
    /^[\?…\.]+$/u.test(compact) ||
    /^n\/a$/iu.test(t) ||
    /^tbd$/iu.test(t) ||
    /^open$/iu.test(t) ||
    /^-+$/u.test(compact)
  );
}

/** Parse `person_label` into person / slot semantics for display and forms. */
export function parseCommitmentPersonSlot(raw: string): ParsedCommitmentPersonSlot {
  const t = raw.trim();
  if (!t) {
    return {
      kind: "budget_line",
      person: null,
      slot: null,
      displayPrimary: "-",
      suppressRawSubtext: true,
    };
  }
  const parts = t.split(/(?:Â·|·)/).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 1) {
    const only = parts[0] ?? "";
    return {
      kind: "budget_line",
      person: null,
      slot: only,
      displayPrimary: only,
      suppressRawSubtext: true,
    };
  }
  const personPart = parts[0] ?? "";
  const slotPart = parts.slice(1).join(" · ");
  if (isPlaceholderPerson(personPart)) {
    return {
      kind: "open_role",
      person: null,
      slot: slotPart || null,
      displayPrimary: slotPart ? `OPEN · ${slotPart}` : "OPEN",
      suppressRawSubtext: true,
    };
  }
  return {
    kind: "person_slot",
    person: personPart,
    slot: slotPart || null,
    displayPrimary: `${personPart} · ${slotPart}`,
    suppressRawSubtext: true,
  };
}

export function isAgreementReviewablePersonLabel(raw: string): boolean {
  const parsed = parseCommitmentPersonSlot(raw);
  if (parsed.person) return true;

  const hyphenParts = raw.split(/\s+-\s+/).map((s) => s.trim()).filter(Boolean);
  if (hyphenParts.length < 2) return false;
  return !isPlaceholderPerson(hyphenParts[0] ?? "");
}

/** Whole-word match for ads / advertisement (case-insensitive) in commitment name fields. */
const GENERAL_EXPENSE_WORD_RE = /\b(ads|advertisements?)\b/i;

export function suggestsBudgetLineExpense(...textParts: (string | null | undefined)[]): boolean {
  const text = textParts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(" ");
  if (!text) return false;
  return GENERAL_EXPENSE_WORD_RE.test(text);
}

export type ComposeCommitmentLabelInput = {
  person: string;
  roleOrSlot: string;
  /**
   * Budget / expense line stores as a single label, not a hire.
   * Mutually exclusive with open-role: leave person empty + unchecked = open hire.
   */
  budgetLineOnly: boolean;
};

/** Build `person_label` for create/update from split form fields. */
export function composeCommitmentPersonLabel(input: ComposeCommitmentLabelInput): string {
  const role = input.roleOrSlot.trim();
  if (!role) {
    throw new Error("Role / slot / budget line is required");
  }
  if (input.budgetLineOnly) {
    return role;
  }
  const person = input.person.trim();
  if (!person) {
    return `OPEN · ${role}`;
  }
  return `${person} · ${role}`;
}

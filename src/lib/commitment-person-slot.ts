/**
 * Commitments store one `person_label` string, often `Person - Role` or `OPEN - Role`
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

export type DiscordCommitmentIdentity = {
  type: "person_hire" | "budget_item" | "open_role";
  typeLabel: "Person hire" | "Budget item" | "Open role";
  primaryLabel: string;
  person: string | null;
  position: string | null;
  budgetItemName: string | null;
  isOpenRole: boolean;
};

function isPlaceholderPerson(s: string): boolean {
  const t = s.trim();
  if (!t) return true;
  const compact = t.replace(/\s/g, "");
  return (
    /^[\?.\u2026]+$/u.test(compact) ||
    /^n\/a$/iu.test(t) ||
    /^tbd$/iu.test(t) ||
    /^open$/iu.test(t) ||
    /^-+$/u.test(compact)
  );
}

function splitCommitmentLabel(raw: string): string[] {
  return raw
    .trim()
    .split(/\s*\u00B7\s*|\s+-\s+/u)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Parse `person_label` into person / slot semantics for display and forms. */
export function parseCommitmentPersonSlot(raw: string): ParsedCommitmentPersonSlot {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      kind: "budget_line",
      person: null,
      slot: null,
      displayPrimary: "-",
      suppressRawSubtext: true,
    };
  }

  if (trimmed.startsWith("BUDGET - ")) {
    const name = trimmed.slice(9);
    return { kind: "budget_line", person: null, slot: name, displayPrimary: name, suppressRawSubtext: true };
  }
  const parts = splitCommitmentLabel(trimmed);
  if (parts.length <= 1) {
    return {
      kind: "budget_line",
      person: null,
      slot: trimmed,
      displayPrimary: trimmed,
      suppressRawSubtext: true,
    };
  }

  const personPart = parts[0] ?? "";
  const slotPart = parts.slice(1).join(" - ");
  if (isPlaceholderPerson(personPart)) {
    return {
      kind: "open_role",
      person: null,
      slot: slotPart || null,
      displayPrimary: slotPart ? `OPEN - ${slotPart}` : "OPEN",
      suppressRawSubtext: true,
    };
  }

  return {
    kind: "person_slot",
    person: personPart,
    slot: slotPart || null,
    displayPrimary: slotPart ? `${personPart} - ${slotPart}` : personPart,
    suppressRawSubtext: true,
  };
}

export function isAgreementReviewablePersonLabel(raw: string): boolean {
  const parsed = parseCommitmentPersonSlot(raw);
  if (raw.trim().startsWith("BUDGET - ")) return false;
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
    return encodeBudgetItemName(role);
  }
  const person = input.person.trim();
  if (!person) {
    return `OPEN - ${role}`;
  }
  return `${person} - ${role}`;
}

export function describeDiscordCommitmentIdentity(raw: string): DiscordCommitmentIdentity {
  const parsed = parseCommitmentPersonSlot(raw);

  if (parsed.kind === "person_slot") {
    return {
      type: "person_hire",
      typeLabel: "Person hire",
      primaryLabel: parsed.person ?? parsed.displayPrimary,
      person: parsed.person,
      position: parsed.slot,
      budgetItemName: null,
      isOpenRole: false,
    };
  }

  if (parsed.kind === "open_role") {
    return {
      type: "open_role",
      typeLabel: "Open role",
      primaryLabel: parsed.slot ?? "Open role",
      person: null,
      position: parsed.slot,
      budgetItemName: null,
      isOpenRole: true,
    };
  }

  return {
    type: "budget_item",
    typeLabel: "Budget item",
    primaryLabel: parsed.slot ?? parsed.displayPrimary,
    person: null,
    position: null,
    budgetItemName: parsed.slot ?? parsed.displayPrimary,
    isOpenRole: false,
  };
}

export function composeDiscordCommitmentLabel(input:
  | { type: "person_hire"; person: string; position: string }
  | { type: "budget_item"; budgetItemName: string }
): string {
  if (input.type === "budget_item") {
    const budgetItemName = input.budgetItemName.trim();
    if (!budgetItemName) throw new Error("Budget item name is required");
    return encodeBudgetItemName(budgetItemName);
  }

  const person = input.person.trim();
  const position = input.position.trim();
  if (!person) throw new Error("Person is required");
  if (!position) throw new Error("Position is required");
  return `${person} - ${position}`;
}

/** Preserve generic budget names containing separators without interpreting them as hires. */
export function encodeBudgetItemName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Budget item name is required");
  return /\s+-\s+|\u00B7/.test(trimmed) ? `BUDGET - ${trimmed}` : trimmed;
}

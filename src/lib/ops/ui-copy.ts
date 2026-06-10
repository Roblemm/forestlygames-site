/** Single source of truth for Loddy-friendly admin UI copy. Routes stay unchanged. */

export const APP_SUBTITLE = "Games, deadlines, payments";

export const NAV_ITEMS = [
  { href: "/admin", label: "Home", emoji: "🏠" },
  { href: "/admin/analytics", label: "Reports", emoji: "📊" },
  { href: "/admin/projects", label: "Games", emoji: "🎮" },
  { href: "/admin/commitments", label: "Money Owed", emoji: "💸" },
  { href: "/admin/payments", label: "Payments", emoji: "✅" },
  { href: "/admin/resources", label: "Funds", emoji: "🏦" },
  { href: "/admin/activity", label: "Activity", emoji: "📝" },
  { href: "/admin/settings", label: "Settings", emoji: "⚙️" },
] as const;

export const PAGE_TITLES = {
  home: { emoji: "🏠", title: "Home" },
  reports: { emoji: "📊", title: "Reports" },
  games: { emoji: "🎮", title: "Games" },
  moneyOwed: { emoji: "💸", title: "Money Owed" },
  payments: { emoji: "✅", title: "Payments" },
  funds: { emoji: "🏦", title: "Funds" },
  activity: { emoji: "📝", title: "Activity" },
  settings: { emoji: "⚙️", title: "Settings" },
  project: { emoji: "🎮", title: "Game" },
} as const;

export const PROJECT_TAB_LABELS: Record<string, string> = {
  overview: "Home",
  commitments: "💸 Money Owed",
  payments: "✅ Payments",
  notes: "📝 Notes",
  settings: "⚙️ Settings",
};

export const COMMITMENT_STATUS_LABELS: Record<string, string> = {
  PLANNED: "🟡 Planned",
  APPROVED: "🟢 Approved",
  PAID: "✅ Paid",
  CANCELLED: "⚫ Cancelled",
};

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  planning: "🟣 Planning",
  active: "🟢 Active",
  testing: "🧪 Testing",
  released: "✅ Released",
  paused: "⏸️ Paused",
  cancelled: "❌ Cancelled",
};

export const QUICK_ACTIONS = {
  addGame: "Add game",
  addPersonRole: "Add person / role",
  recordPayment: "Record payment",
  viewGmgBudget: "View PartnerStudio budget",
  open: "Open",
  edit: "Edit",
  archive: "Archive",
  addCost: "Add cost",
  addNote: "Add note",
  pay: "Pay",
  saveNotes: "Save notes",
} as const;

export const COLUMN_LABELS = {
  game: "Game",
  studio: "Studio",
  status: "Status",
  deadline: "Deadline",
  lead: "Lead",
  paid: "Paid",
  stillOwe: "Still owe",
  budgetLeft: "Budget left",
  actions: "Actions",
  personSlot: "Person / role",
  amount: "Amount",
  due: "Due",
  agreement: "🧾 Agreement",
  personCost: "Person / cost",
  paidFrom: "Paid from",
} as const;

export const FORM_LABELS = {
  newCommitmentTitle: "Add money owed / budget line",
  editCommitmentTitle: "Edit money owed",
  personOptional: "Person — leave blank for open role",
  whatIsThisFor: "What is this for?",
  budgetLineOnly: "This is not a person, just a budget item",
  amount: "Amount",
  nextDueDate: "Next due date",
  needsAgreement: "Needs agreement?",
  recordPaymentTitle: "Record payment",
  editPaymentTitle: "Edit payment",
  paidAt: "Paid on",
  paidFrom: "Paid from",
  reference: "Reference (optional)",
  notesOptional: "Notes (optional)",
  currency: "Currency",
  savePayment: "Save payment",
  saveChanges: "Save changes",
  addCommitment: "Add cost",
  discardChanges: "Discard unsaved changes?",
} as const;

export const FILTER_LABELS = {
  stillOwe: "Still owe",
  all: "All",
  unpaidFirst: "Unpaid first",
  showArchived: "Show archived",
  hideArchived: "Hide archived",
} as const;

export const EMPTY_STATES = {
  noGames: "No games in this view.",
  noMoneyOwed: "No money owed yet.",
  noPayments: "No payments recorded yet.",
  noActivity: "Nothing logged yet.",
  noOpenPayments: "✅ No open payments",
} as const;

export const HELP = {
  home: `Your command center: what needs attention, what's due soon, and quick actions. PartnerStudio budget details are below when you need them.`,
  games: `All your games in one place. Open a game to see money owed, payments, and deadlines. Archived games are hidden unless you turn on Show archived.`,
  moneyOwed: `Everyone and everything you still owe money to. Green Approved means ready to pay. Yellow Planned means on the list but not cleared yet.`,
  payments: `Money you've already paid out. Edit or delete a row if you made a mistake — the game's totals update automatically.`,
  funds: `High-level view of available money and accounts. Use this when you need the big picture, not day-to-day game costs.`,
  reports: `Charts for spending and release timing. Helpful for reviews — not needed for everyday tasks.`,
  activity: `A log of who changed what. Filter by person if you're looking for a specific edit.`,
  settings: `Studio budgets and funding pools. Most day-to-day work happens on Home and Games — come here when you need to adjust caps or accounts.`,
  project: `Use the tabs to switch between overview, money owed, payments, and notes. Changes are logged automatically.`,
} as const;

/** PartnerStudio board plain-language labels (values interpolated at runtime). */
export function gmgBudgetTitle(capFormatted: string): string {
  return `PartnerStudio ${capFormatted} budget`;
}

export const PartnerStudio_LABELS = {
  stillOwe: "Still owe",
  paid: "Paid",
  notAssignedToGames: "Not assigned to games yet",
  freeBudget: "Free budget",
  leftAfterGameBudgets: "Left after game budgets",
  leftAfterMoneyOwed: "Left after money owed",
  gameBudgetsAssigned: "Assigned to games",
  coffeePaid: "Coffee paid",
  roomAfterCoffee: "Room after Coffee payouts",
  showBudgetDetails: "Show budget details",
} as const;

export const SECTION_TITLES = {
  needsAttention: "⚠️ Needs attention",
  dueSoon: "📅 Due soon",
  stillOwe: "💸 Still owe",
  activeGames: "🎮 Active games",
  agreementsNeedReview: "⚠️ Agreements need review",
  dueSoon14: "📅 Due soon (next 14 days)",
  budgetDetails: "Budget details",
  internalCosts: "Internal costs",
  nextAction: "Next action",
  dangerZone: "Danger zone",
} as const;

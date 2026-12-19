/** Single source of truth for clear, user-facing admin UI copy. Routes stay unchanged. */

export const APP_EYEBROW = "ForestlyGames Studio";
export const APP_TITLE = "Command Center";
export const APP_SUBTITLE = "Studio overview, staffing, and payouts";
export const APP_DESCRIPTION =
  "A calmer place to track game health, people, money, and the next thing that needs attention.";
export const APP_STATUS_BADGE = "Admin workspace";

export const NAV_ITEMS = [
  { href: "/admin", label: "Overview", emoji: "🏠" },
  { href: "/admin/analytics", label: "Reports", emoji: "📊" },
  { href: "/admin/acquisition", label: "Acquisition", emoji: "↗" },
  { href: "/admin/projects", label: "Games", emoji: "🎮" },
  { href: "/admin/commitments", label: "Commitments", emoji: "💸" },
  { href: "/admin/payments", label: "Payments", emoji: "✅" },
  { href: "/admin/advertising", label: "Advertising", emoji: "📣" },
  { href: "/admin/reconciliation", label: "Reconciliation", emoji: "🧾" },
  { href: "/admin/overhead", label: "Overhead", emoji: "🗓️" },
  { href: "/admin/resources", label: "Funds", emoji: "🏦" },
  { href: "/admin/activity", label: "Activity", emoji: "📝" },
  { href: "/admin/settings", label: "Settings", emoji: "⚙️" },
] as const;

export const PAGE_TITLES = {
  home: { emoji: "Home", title: "Overview" },
  reports: { emoji: "Trends", title: "Reports" },
  acquisition: { emoji: "Growth", title: "Acquisition" },
  games: { emoji: "Games", title: "Games" },
  moneyOwed: { emoji: "Budget", title: "Bills & plans" },
  payments: { emoji: "Paid", title: "Payments" },
  funds: { emoji: "Cash", title: "Funds" },
  activity: { emoji: "Log", title: "Activity" },
  settings: { emoji: "Setup", title: "Settings" },
  project: { emoji: "Game", title: "Game" },
} as const;

export const PROJECT_TAB_LABELS: Record<string, string> = {
  overview: "Overview",
  commitments: "Commitments",
  payments: "Payments",
  notes: "Notes",
  settings: "Settings",
};

export const COMMITMENT_STATUS_LABELS: Record<string, string> = {
  PLANNED: "Planned",
  APPROVED: "Approved",
  PAID: "Paid",
  CANCELLED: "Cancelled",
};

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  planning: "Planning",
  active: "Active",
  updating: "Updating",
  testing: "Testing",
  released: "Released",
  paused: "Paused",
  cancelled: "Cancelled",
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
  agreement: "Agreement",
  personCost: "Person / cost",
  paidFrom: "Paid from",
} as const;

export const FORM_LABELS = {
  newCommitmentTitle: "Add commitment or budget line",
  editCommitmentTitle: "Edit commitment",
  personOptional: "Person - leave blank for an open role",
  whatIsThisFor: "What is this for?",
  budgetLineOnly: "This is a budget item, not a person",
  amount: "Amount",
  nextDueDate: "Next due date",
  needsAgreement: "Needs agreement review?",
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
  noMoneyOwed: "No commitments yet.",
  noPayments: "No payments recorded yet.",
  noActivity: "Nothing logged yet.",
  noOpenPayments: "No open payments",
} as const;

export const HELP = {
  home: `This is your studio overview: what needs attention, what is due soon, and the quickest path back into the work.`,
  games: `Browse every game in one place. Open a game to review commitments, payments, notes, and deadlines without digging through internal tooling terms.`,
  moneyOwed: `Track upcoming commitments and budget lines in plain language. Approved items are ready to pay, while planned items still need a final green light.`,
  payments: `Review recorded payouts and correct mistakes without leaving the dashboard. Totals update automatically when you edit or remove a payment.`,
  funds: `A high-level look at available money, accounts, and reserves. This is the big-picture view for budget health.`,
  reports: `Use these charts for trend checks, pacing reviews, and release planning. They are here when you want context, not clutter.`,
  activity: `A clear log of who changed what, and when. Filter by person if you are retracing a specific update.`,
  settings: `Studio caps, funding pools, and shared admin controls live here. Most day-to-day work should stay in Overview, Games, and Payments.`,
  project: `Switch between overview, commitments, payments, notes, and settings for this game. Changes are logged automatically as you work.`,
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
  coffeePaid: "demo-fund paid",
  roomAfterCoffee: "Room after Coffee payouts",
  showBudgetDetails: "Show budget details",
} as const;

export const SECTION_TITLES = {
  needsAttention: "Needs attention",
  dueSoon: "Due soon",
  stillOwe: "Outstanding",
  activeGames: "Active games",
  agreementsNeedReview: "Agreements needing review",
  dueSoon14: "Due soon (next 14 days)",
  budgetDetails: "Budget details",
  internalCosts: "Internal costs",
  nextAction: "Next action",
  dangerZone: "Danger zone",
} as const;

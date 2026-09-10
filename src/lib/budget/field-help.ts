/** Short explanations for admin tables and forms (hover tooltips). */
export const FIELD_HELP = {
  studio: "Which studio owns this game (e.g. Moonlit Studio or Forestly Games).",
  projectName: "The game name as you want it shown here.",
  status: "Where the game is in its lifecycle — Planning, Active, Testing, Released, Paused, or Cancelled.",
  startDate: "When work on this game started.",
  targetDeadline: "Target launch or due date.",
  actualReleaseDate: "When the game actually shipped.",
  projectLead: "Who leads the game day to day.",
  priority: "Low, Normal, or High — helps sort what needs attention.",
  projectNotes: "Notes and context for this game.",
  internalNotes: "Internal notes (not shown on public pages).",
  lastUpdate: "Latest status update.",
  projectBudgetUsd: "USD budget for this game.",
  robuxBudget: "Robux set aside for this game.",
  usdBudgetSheet: "Extra USD from the game plan (advanced).",
  budgetsTotalUsdSheet: "Total planned spend (advanced).",
  budgetSourceSheet: "Internal import label (advanced).",
  studioCapReserve: "Legacy imported reserve field; current allocations use the game budget.",
  budgetRule: "How this game counts in roll-ups (advanced).",
  fundingSource: "Where funding comes from (e.g. investor pool).",

  commitmentPerson: "Who this is for — a person, open role, or vendor. Leave person blank for an open hire.",
  commitmentNotes: "Extra notes about this line.",
  commitmentAmount: "How much is owed. Robux lines show Robux; hover for USD equivalent.",
  commitmentCurrency: "USD or Robux.",
  commitmentRobuxNative: "Robux amount when this line is in Robux.",
  commitmentDue: "When payment is due or expected.",
  commitmentPaidColumn: "Paid lines show the last payment date. Unpaid lines show what's left.",
  commitmentStatus: "Planned = on the list. Approved = ready to pay. Paid = done. Cancelled = voided.",
  commitmentCode: "Internal reference code (advanced — hidden in simple view).",
  agreementReview: "Check if paperwork or terms still need review.",

  paymentAmount: "How much was paid.",
  paymentDate: "When the payment happened.",
  paymentMethod: "Which account or method was used.",

  accountName: "Name of a cash or Robux account.",
  accountType: "USD cash, Robux, or credit line.",
  accountBalance: "Balance in the account's native unit.",
  usdEquivalent: "Approximate USD value.",
  owner: "Who owns this account.",

  resourceOwner: "Who holds this resource.",
  resourceType: "Category (software, hardware, grant, etc.).",
  resourceUsd: "Approximate USD value.",

  gmgCap: "Approved budget for PartnerStudio games. Actual costs can exceed it and must still be recorded.",
  dashboardSpent: "Total paid so far on this game.",
  dashboardLiab30: "Money still owed with due dates in the next 30 days.",
  adminTableActions: "Open the game, edit settings, add a cost, or archive.",
  commitmentEditColumn: "Edit this line.",

  budgetPressurePaid: "Total paid on this game.",
  budgetPressureOpenLines: "Remaining approved agreements plus planned costs; excludes amounts already paid.",
  budgetPressureRemaining: "Allocation after recorded payments and remaining approved/planned costs. An overage is not a negative original budget.",
} as const;

export type FieldHelpKey = keyof typeof FIELD_HELP;

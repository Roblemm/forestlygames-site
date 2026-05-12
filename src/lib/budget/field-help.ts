/** Short explanations for admin tables and forms (hover tooltips). */
export const FIELD_HELP = {
  studio: "Which company owns this project (e.g. Moonlit Studio vs Forestly Games). Used for studio-wide budget totals.",
  projectName: "The game or project name as you want it shown here.",
  status: "Active / Released / Cancelled — whether the project is live, shipped, or retired.",
  projectBudgetUsd: "Main USD budget number for this project in the admin (used in cap and roll-up math).",
  robuxBudget: "Robux set aside for this project (stored as Robux, not dollars).",
  usdBudgetSheet: "Extra USD budget line from the game’s plan (if you track it separately).",
  budgetsTotalUsdSheet: "Total planned spend in USD for this game, when you track a separate “planned total” number.",
  budgetSourceSheet: "Optional internal label — only needed if your import tools use it to match rows.",
  studioCapReserve: "Amount reserved against the parent studio’s hard cap for this project.",
  budgetRule:
    "Normal: commitments and payments drive the detailed picture. Paid only: some roll-ups only count money that has already gone out.",
  fundingSource: "Where project funding is attributed (e.g. investor or internal pool).",

  commitmentPerson: "Who this line is for (person, role, or vendor label).",
  commitmentNotes: "Notes: scope, negotiation, or payout references.",
  commitmentAmount:
    "USD lines show dollars. ROBUX lines show Robux (the site stores a USD equivalent using your Settings rate). Hover a Robux cell for the dollar amount.",
  commitmentCurrency: "Whether this line is counted in USD or in Robux.",
  commitmentRobuxNative: "Robux amount derived from the stored USD equivalent when this line is ROBUX, using your Settings rate.",
  commitmentDue: "When this obligation is due or expected.",
  commitmentPaidColumn:
    "For PAID lines: last payment date and a link to payments for this project. Unpaid lines show “Unpaid.” PAID still reflects all payments on the line.",
  commitmentStatus:
    "PAID = fully paid out; CANCELLED = voided; APPROVED = OK to pay; PLANNED = on the list but not cleared to pay yet.",
  commitmentCode: "Optional internal reference (e.g. Discord codes). Not shown in the main grid.",
  agreementReview: "Check this if paperwork or terms still need a human review.",

  paymentAmount: "How much was paid against the commitment.",
  paymentDate: "When the payment happened.",
  paymentMethod: "Which account or method was used (e.g. business card, group Robux pool).",

  accountName: "Friendly name of a cash or Robux account.",
  accountType: "USD cash, Robux balance, or credit line.",
  accountBalance: "Balance in the account’s native unit (dollars or Robux).",
  usdEquivalent: "Approximate USD value using your Settings rates for Robux.",
  owner: "Who owns or is responsible for this account.",

  resourceOwner: "Who holds or contributed this resource.",
  resourceType: "Category (software, hardware, grant, etc.).",
  resourceUsd: "Approximate USD value for portfolio roll-ups.",

  gmgCap: "Hard ceiling for Moonlit Studio studio spend in USD.",
  dashboardSpent: "Live total of payment rows recorded against this project.",
  dashboardLiab30: "Live unpaid APPROVED / PLANNED obligations due in the next 30 days. CANCELLED lines are excluded.",
  adminTableActions: "Commitments: jump to this project’s commitments. Here: open this project’s budget and payments.",
  commitmentEditColumn: "Opens an editor for this commitment only.",

  budgetPressurePaid: "Total paid in USD for this project (including commitments marked PAID and related roll-ups).",
  budgetPressureOpenLines: "Unpaid obligations: APPROVED + PLANNED commitment amounts in USD (excludes PAID and CANCELLED).",
  budgetPressureRemaining: "USD budget minus paid minus open lines. Negative means you’re over the planning envelope.",
} as const;

export type FieldHelpKey = keyof typeof FIELD_HELP;

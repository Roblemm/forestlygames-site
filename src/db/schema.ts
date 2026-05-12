import {
  boolean,
  date,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const budgetPolicyEnum = pgEnum("budget_policy", ["flexible", "hard_cap"]);
export const budgetRuleEnum = pgEnum("budget_rule", ["normal", "paid_only"]);

export const studios = pgTable("studios", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  budgetPolicy: budgetPolicyEnum("budget_policy").notNull().default("flexible"),
  overallCapAmount: numeric("overall_cap_amount", { precision: 14, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fundingSources = pgTable("funding_sources", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  owningStudioId: uuid("owning_studio_id")
    .notNull()
    .references(() => studios.id, { onDelete: "restrict" }),
  fundingSourceId: uuid("funding_source_id").references(() => fundingSources.id, {
    onDelete: "set null",
  }),
  name: text("name").notNull(),
  status: text("status").notNull().default("Active"),
  projectBudgetAmount: numeric("project_budget_amount", { precision: 14, scale: 2 }),
  /** Top-line Robux budget from per-game workbook tabs (native Robux, not USD). */
  robuxBudgetAlloc: numeric("robux_budget_alloc", { precision: 18, scale: 2 }),
  /** USD budget line from the same tabs (row under “USD BUDGET”). */
  usdBudgetSheet: numeric("usd_budget_sheet", { precision: 14, scale: 2 }),
  /** “Budgets total” companion column from the game tab, in USD terms where applicable. */
  budgetsTotalUsdSheet: numeric("budgets_total_usd_sheet", { precision: 14, scale: 2 }),
  /** Source Excel tab name when imported from the original workbook. */
  budgetSourceSheet: text("budget_source_sheet"),
  /** Dashboard tab: 30-day liabilities (USD) for this project row. */
  dashboardLiab30Usd: numeric("dashboard_liab_30_usd", { precision: 14, scale: 2 }),
  /** Dashboard tab: 60-day liabilities (USD). */
  dashboardLiab60Usd: numeric("dashboard_liab_60_usd", { precision: 14, scale: 2 }),
  /** Dashboard tab: Total USD column. */
  dashboardTotalUsd: numeric("dashboard_total_usd", { precision: 14, scale: 2 }),
  /** Dashboard tab: Spent column. */
  dashboardSpentUsd: numeric("dashboard_spent_usd", { precision: 14, scale: 2 }),
  countsAgainstStudioCap: boolean("counts_against_studio_cap").notNull().default(true),
  budgetRule: budgetRuleEnum("budget_rule").notNull().default("normal"),
  studioCapReserve: numeric("studio_cap_reserve", { precision: 14, scale: 2 }),
  /** Internal / studio overhead — excluded from game budget grids; commitments still attach here. */
  isOverhead: boolean("is_overhead").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commitments = pgTable("commitments", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  personLabel: text("person_label").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  dueDate: date("due_date"),
  status: text("status").notNull().default("APPROVED"),
  publicCode: text("public_code").unique(),
  agreementNeedsReview: boolean("agreement_needs_review").notNull().default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable("payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  commitmentId: uuid("commitment_id")
    .notNull()
    .references(() => commitments.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
  method: text("method"),
  reference: text("reference"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const resourceLines = pgTable("resource_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerLabel: text("owner_label"),
  resourceType: text("resource_type").notNull(),
  amountNative: numeric("amount_native", { precision: 14, scale: 2 }),
  usdEquivalent: numeric("usd_equivalent", { precision: 14, scale: 2 }).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Key/value pairs from the workbook “Settings” tab (e.g. robux_to_usd). */
export const budgetSettings = pgTable("budget_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Liquid accounts from the “Accounts” tab (USD, Robux converted, credit lines). */
export const ledgerAccounts = pgTable("ledger_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  accountName: text("account_name").notNull(),
  accountType: text("account_type").notNull(),
  balanceNative: numeric("balance_native", { precision: 18, scale: 2 }),
  creditLimit: numeric("credit_limit", { precision: 18, scale: 2 }),
  availableCredit: numeric("available_credit", { precision: 18, scale: 2 }),
  usdEquivalent: numeric("usd_equivalent", { precision: 14, scale: 2 }).notNull(),
  ownerLabel: text("owner_label"),
  notes: text("notes"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const openRoles = pgTable("open_roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  status: text("status").notNull().default("Open"),
  reservedUsd: numeric("reserved_usd", { precision: 14, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const studiosRelations = relations(studios, ({ many }) => ({
  projects: many(projects),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  studio: one(studios, {
    fields: [projects.owningStudioId],
    references: [studios.id],
  }),
  fundingSource: one(fundingSources, {
    fields: [projects.fundingSourceId],
    references: [fundingSources.id],
  }),
  commitments: many(commitments),
  openRoles: many(openRoles),
}));

export const commitmentsRelations = relations(commitments, ({ one, many }) => ({
  project: one(projects, {
    fields: [commitments.projectId],
    references: [projects.id],
  }),
  payments: many(payments),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  commitment: one(commitments, {
    fields: [payments.commitmentId],
    references: [commitments.id],
  }),
}));

export const fundingSourcesRelations = relations(fundingSources, ({ many }) => ({
  projects: many(projects),
}));

export const openRolesRelations = relations(openRoles, ({ one }) => ({
  project: one(projects, {
    fields: [openRoles.projectId],
    references: [projects.id],
  }),
}));

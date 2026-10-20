import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  primaryKey,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

export const budgetPolicyEnum = pgEnum("budget_policy", ["flexible", "hard_cap"]);
export const budgetRuleEnum = pgEnum("budget_rule", ["normal", "paid_only"]);
export const adminRoleEnum = pgEnum("admin_role", ["owner", "program_manager", "project_manager"]);

export const studios = pgTable("studios", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  budgetPolicy: budgetPolicyEnum("budget_policy").notNull().default("flexible"),
  overallCapAmount: numeric("overall_cap_amount", { precision: 14, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({ capNonnegative: check("studios_cap_nonnegative", sql`${table.overallCapAmount} IS NULL OR ${table.overallCapAmount} >= 0`) }));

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
  startDate: date("start_date"),
  originalDeadline: date("original_deadline"),
  targetDeadline: date("target_deadline"),
  actualReleaseDate: date("actual_release_date"),
  projectLead: text("project_lead"),
  priority: text("priority").notNull().default("normal"),
  notes: text("notes"),
  internalNotes: text("internal_notes"),
  lastUpdate: text("last_update"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  budgetNonnegative: check("projects_budget_nonnegative", sql`${table.projectBudgetAmount} IS NULL OR ${table.projectBudgetAmount} >= 0`),
  robuxBudgetNonnegative: check("projects_robux_budget_nonnegative", sql`${table.robuxBudgetAlloc} IS NULL OR ${table.robuxBudgetAlloc} >= 0`),
  studioStatusIdx: index("projects_studio_status_idx").on(
    table.owningStudioId,
    table.isOverhead,
    table.status,
    table.archivedAt,
  ),
}));

export const adminActivityLog = pgTable("admin_activity_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  projectName: text("project_name"),
  actorLabel: text("actor_label").notNull(),
  actorUserId: text("actor_user_id"),
  eventType: text("event_type").notNull(),
  summary: text("summary").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  before: jsonb("before").$type<Record<string, unknown>>(),
  after: jsonb("after").$type<Record<string, unknown>>(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  actorUserCreatedAtIdx: index("admin_activity_actor_user_created_at_idx").on(
    table.actorUserId,
    table.createdAt,
  ),
  actorLabelCreatedAtIdx: index("admin_activity_actor_label_created_at_idx").on(
    table.actorLabel,
    table.createdAt,
  ),
}));

export const projectActivityLog = pgTable("project_activity_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  eventType: text("event_type").notNull(),
  summary: text("summary").notNull(),
  actorLabel: text("actor_label"),
  before: jsonb("before").$type<Record<string, unknown>>(),
  after: jsonb("after").$type<Record<string, unknown>>(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commitments = pgTable("commitments", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  personLabel: text("person_label").notNull(),
  /** Native currency units; convert Robux to USD only in reporting. */
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  dueDate: date("due_date"),
  status: text("status").notNull().default("APPROVED"),
  publicCode: text("public_code").unique(),
  agreementNeedsReview: boolean("agreement_needs_review").notNull().default(true),
  isLocked: boolean("is_locked").notNull().default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  amountNonnegative: check("commitments_amount_nonnegative", sql`${table.amount} >= 0`),
  validStatus: check("commitments_status_valid", sql`${table.status} IN ('APPROVED','PLANNED','PAID','CANCELLED')`),
  projectStatusDueDateIdx: index("commitments_project_status_due_date_idx").on(
    table.projectId,
    table.status,
    table.dueDate,
  ),
  projectAgreementReviewIdx: index("commitments_project_agreement_review_idx").on(
    table.projectId,
    table.agreementNeedsReview,
    table.status,
  ),
}));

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
  status: text("status").notNull().default("Recorded"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  amountPositive: check("payments_amount_positive", sql`${table.amount} > 0`),
  commitmentStatusPaidAtIdx: index("payments_commitment_status_paid_at_idx").on(
    table.commitmentId,
    table.status,
    table.paidAt,
  ),
  onePendingPerCommitmentIdx: uniqueIndex("payments_one_pending_per_commitment_idx")
    .on(table.commitmentId)
    .where(sql`${table.status} = 'Pending'`),
}));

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
  filledByCommitmentId: uuid("filled_by_commitment_id").references(() => commitments.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const discordUsers = pgTable("discord_users", {
  id: text("id").primaryKey(),
  username: text("username"),
  globalName: text("global_name"),
  displayName: text("display_name"),
  avatar: text("avatar"),
  isBot: boolean("is_bot").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  developerState: text("developer_state").notNull().default("unknown"),
  joinedAt: timestamp("joined_at", { withTimezone: true }),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const discordRoles = pgTable("discord_roles", {
  id: text("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  roleType: text("role_type").notNull().default("unknown"),
  color: integer("color"),
  position: integer("position"),
  isManaged: boolean("is_managed").notNull().default(false),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const discordChannels = pgTable("discord_channels", {
  id: text("id").primaryKey(),
  guildId: text("guild_id").notNull(),
  parentId: text("parent_id"),
  parentName: text("parent_name"),
  name: text("name").notNull(),
  channelType: text("channel_type").notNull(),
  purpose: text("purpose").notNull().default("unknown"),
  mappedProjectId: uuid("mapped_project_id").references(() => projects.id, { onDelete: "set null" }),
  isArchived: boolean("is_archived").notNull().default(false),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectDiscordLinks = pgTable("project_discord_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").references(() => discordChannels.id, { onDelete: "set null" }),
  categoryId: text("category_id").references(() => discordChannels.id, { onDelete: "set null" }),
  accessRoleId: text("access_role_id").references(() => discordRoles.id, { onDelete: "set null" }),
  agreementThreadId: text("agreement_thread_id"),
  linkType: text("link_type").notNull().default("project"),
  source: text("source").notNull().default("manual"),
  createdByDiscordUserId: text("created_by_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerProjectMemberships = pgTable(
  "developer_project_memberships",
  {
    discordUserId: text("discord_user_id")
      .notNull()
      .references(() => discordUsers.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    roleId: text("role_id").references(() => discordRoles.id, { onDelete: "set null" }),
    detectedSource: text("detected_source").notNull().default("unknown"),
    linkedCommitmentId: uuid("linked_commitment_id").references(() => commitments.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").notNull().default(true),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.discordUserId, table.projectId] }),
  }),
);

export const agreementThreads = pgTable("agreement_threads", {
  threadId: text("thread_id").primaryKey(),
  guildId: text("guild_id").notNull(),
  parentChannelId: text("parent_channel_id").references(() => discordChannels.id, {
    onDelete: "set null",
  }),
  discordUserId: text("discord_user_id").references(() => discordUsers.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  status: text("status").notNull().default("needs_review"),
  lastAgreementPostAt: timestamp("last_agreement_post_at", { withTimezone: true }),
  linkedCommitmentId: uuid("linked_commitment_id").references(() => commitments.id, {
    onDelete: "set null",
  }),
  evidence: jsonb("evidence").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // --- manager onboarding sign-off ---
  managerId: text("manager_id").references(() => discordUsers.id, { onDelete: "set null" }),
  openRoleId: uuid("open_role_id").references(() => openRoles.id, { onDelete: "set null" }),
  proposedRole: text("proposed_role"),
  proposedAmountUsd: numeric("proposed_amount_usd", { precision: 14, scale: 2 }),
  proposedCurrency: text("proposed_currency").notNull().default("USD"),
  proposedDueDate: date("proposed_due_date"),
  hireAgreedAt: timestamp("hire_agreed_at", { withTimezone: true }),
  managerAgreedAt: timestamp("manager_agreed_at", { withTimezone: true }),
  ownerAgreedAt: timestamp("owner_agreed_at", { withTimezone: true }),
  signoffMessageId: text("signoff_message_id"),
  notes: text("notes"),
}, (table) => ({
  projectUserCreatedAtIdx: index("agreement_threads_project_user_created_at_idx").on(
    table.projectId,
    table.discordUserId,
    table.createdAt,
  ),
}));

export const projectOnboardings = pgTable("project_onboardings", {
  id: uuid("id").defaultRandom().primaryKey(),
  discordUserId: text("discord_user_id")
    .notNull()
    .references(() => discordUsers.id, { onDelete: "cascade" }),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  managerId: text("manager_id")
    .notNull()
    .references(() => discordUsers.id, { onDelete: "set null" }),
  role: text("role"),
  agreementThreadId: text("agreement_thread_id").references(() => agreementThreads.threadId, {
    onDelete: "set null",
  }),
  panelChannelId: text("panel_channel_id"),
  panelMessageId: text("panel_message_id"),
  channelAccessGrantedAt: timestamp("channel_access_granted_at", { withTimezone: true }),
  status: text("status").notNull().default("in_progress"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const discordMessageActivityDaily = pgTable(
  "discord_message_activity_daily",
  {
    day: date("day").notNull(),
    discordUserId: text("discord_user_id")
      .notNull()
      .references(() => discordUsers.id, { onDelete: "cascade" }),
    channelId: text("channel_id")
      .notNull()
      .references(() => discordChannels.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    messageCount: integer("message_count").notNull().default(0),
    firstMessageAt: timestamp("first_message_at", { withTimezone: true }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.day, table.discordUserId, table.channelId] }),
  }),
);

export const opsRiskEvents = pgTable("ops_risk_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  stableKey: text("stable_key").notNull().unique(),
  riskType: text("risk_type").notNull(),
  severity: text("severity").notNull().default("medium"),
  discordUserId: text("discord_user_id").references(() => discordUsers.id, { onDelete: "set null" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  evidence: jsonb("evidence").$type<Record<string, unknown>>(),
  status: text("status").notNull().default("open"),
  assignedReviewerDiscordUserId: text("assigned_reviewer_discord_user_id").references(
    () => discordUsers.id,
    { onDelete: "set null" },
  ),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerWarnings = pgTable("developer_warnings", {
  id: uuid("id").defaultRandom().primaryKey(),
  discordUserId: text("discord_user_id")
    .notNull()
    .references(() => discordUsers.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  warningType: text("warning_type").notNull(),
  severity: text("severity").notNull().default("medium"),
  note: text("note").notNull(),
  evidence: jsonb("evidence").$type<Record<string, unknown>>(),
  issuedByDiscordUserId: text("issued_by_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  status: text("status").notNull().default("open"),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const botAuditLog = pgTable("bot_audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  stableKey: text("stable_key").unique(),
  eventType: text("event_type").notNull(),
  action: text("action").notNull(),
  actorDiscordUserId: text("actor_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  targetType: text("target_type"),
  targetId: text("target_id"),
  guildId: text("guild_id"),
  channelId: text("channel_id"),
  before: jsonb("before").$type<Record<string, unknown>>(),
  after: jsonb("after").$type<Record<string, unknown>>(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const discordSyncState = pgTable("discord_sync_state", {
  key: text("key").primaryKey(),
  guildId: text("guild_id").notNull(),
  scope: text("scope").notNull(),
  channelId: text("channel_id"),
  lastDiscordSnowflake: text("last_discord_snowflake"),
  lastSuccessfulSyncAt: timestamp("last_successful_sync_at", { withTimezone: true }),
  lastError: text("last_error"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const discordBotSettings = pgTable("discord_bot_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedByDiscordUserId: text("updated_by_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const adminUsers = pgTable("admin_users", {
  discordUserId: text("discord_user_id")
    .primaryKey()
    .references(() => discordUsers.id, { onDelete: "cascade" }),
  role: adminRoleEnum("role").notNull(),
  displayName: text("display_name"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const adminRoleProjectAccess = pgTable(
  "admin_role_project_access",
  {
    role: adminRoleEnum("role").notNull(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.role, table.projectId] }),
  }),
);

export const adminUserProjectAccess = pgTable(
  "admin_user_project_access",
  {
    discordUserId: text("discord_user_id")
      .notNull()
      .references(() => adminUsers.discordUserId, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    isProjectLead: boolean("is_project_lead").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.discordUserId, table.projectId] }),
  }),
);

/** Durable archive of Discord text that the local bot was permitted to read. */
export const discordArchivedMessages = pgTable(
  "discord_archived_messages",
  {
    id: text("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    parentChannelId: text("parent_channel_id"),
    authorDiscordUserId: text("author_discord_user_id").notNull(),
    authorUsername: text("author_username"),
    authorDisplayName: text("author_display_name"),
    content: text("content").notNull().default(""),
    embeds: jsonb("embeds").$type<Array<Record<string, unknown>>>().notNull().default([]),
    attachments: jsonb("attachments").$type<Array<Record<string, unknown>>>().notNull().default([]),
    attachmentSummaries: jsonb("attachment_summaries").$type<Array<Record<string, unknown>>>().notNull().default([]),
    referencedMessageId: text("referenced_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    firstArchivedAt: timestamp("first_archived_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    summarySearchIdx: index("discord_archived_messages_summary_search_idx").using("gin", sql`to_tsvector('simple', ${table.attachmentSummaries}::text)`),
    guildCreatedIdx: index("discord_archived_messages_guild_created_idx").on(table.guildId, table.createdAt),
    channelCreatedIdx: index("discord_archived_messages_channel_created_idx").on(table.channelId, table.createdAt),
    authorCreatedIdx: index("discord_archived_messages_author_created_idx").on(table.authorDiscordUserId, table.createdAt),
  }),
);

/** A durable, locally-executed Discord archive backfill request. */
export const discordArchiveJobs = pgTable(
  "discord_archive_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    guildId: text("guild_id").notNull(),
    lookbackDays: integer("lookback_days").notNull(),
    status: text("status").notNull().default("pending"),
    requestedBy: text("requested_by").notNull().default("local"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastError: text("last_error"),
    channelsTotal: integer("channels_total").notNull().default(0),
    channelsCompleted: integer("channels_completed").notNull().default(0),
    messagesArchived: integer("messages_archived").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    guildStatusIdx: index("discord_archive_jobs_guild_status_idx").on(table.guildId, table.status, table.updatedAt),
  }),
);

export const paymentInitiations = pgTable("payment_initiations", {
  id: uuid("id").defaultRandom().primaryKey(),
  commitmentId: uuid("commitment_id")
    .notNull()
    .references(() => commitments.id, { onDelete: "cascade" }),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  hireDiscordUserId: text("hire_discord_user_id")
    .notNull()
    .references(() => discordUsers.id, { onDelete: "restrict" }),
  initiatedByDiscordUserId: text("initiated_by_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id"),
  hireProvidedAt: timestamp("hire_provided_at", { withTimezone: true }),
  hirePaymentDetails: text("hire_payment_details"),
  ownerApprovedAt: timestamp("owner_approved_at", { withTimezone: true }),
  ownerApprovedByDiscordUserId: text("owner_approved_by_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  coffeeNotifiedAt: timestamp("coffee_notified_at", { withTimezone: true }),
  coffeePaidAt: timestamp("coffee_paid_at", { withTimezone: true }),
  coffeePaidByDiscordUserId: text("coffee_paid_by_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  ownerNotifiedAt: timestamp("owner_notified_at", { withTimezone: true }),
  ownerCompletedAt: timestamp("owner_completed_at", { withTimezone: true }),
  ownerCompletedByDiscordUserId: text("owner_completed_by_discord_user_id").references(() => discordUsers.id, {
    onDelete: "set null",
  }),
  status: text("status").notNull().default("awaiting_hire"),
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
  discordLinks: many(projectDiscordLinks),
  developerMemberships: many(developerProjectMemberships),
  agreementThreads: many(agreementThreads),
  riskEvents: many(opsRiskEvents),
  developerWarnings: many(developerWarnings),
  activityLog: many(projectActivityLog),
}));

export const projectActivityLogRelations = relations(projectActivityLog, ({ one }) => ({
  project: one(projects, {
    fields: [projectActivityLog.projectId],
    references: [projects.id],
  }),
}));

export const adminActivityLogRelations = relations(adminActivityLog, ({ one }) => ({
  project: one(projects, {
    fields: [adminActivityLog.projectId],
    references: [projects.id],
  }),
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

export const discordChannelsRelations = relations(discordChannels, ({ one, many }) => ({
  mappedProject: one(projects, {
    fields: [discordChannels.mappedProjectId],
    references: [projects.id],
  }),
  projectLinksByChannel: many(projectDiscordLinks, { relationName: "projectLinkChannel" }),
  projectLinksByCategory: many(projectDiscordLinks, { relationName: "projectLinkCategory" }),
  messageActivity: many(discordMessageActivityDaily),
}));

export const projectDiscordLinksRelations = relations(projectDiscordLinks, ({ one }) => ({
  project: one(projects, {
    fields: [projectDiscordLinks.projectId],
    references: [projects.id],
  }),
  channel: one(discordChannels, {
    fields: [projectDiscordLinks.channelId],
    references: [discordChannels.id],
    relationName: "projectLinkChannel",
  }),
  category: one(discordChannels, {
    fields: [projectDiscordLinks.categoryId],
    references: [discordChannels.id],
    relationName: "projectLinkCategory",
  }),
  accessRole: one(discordRoles, {
    fields: [projectDiscordLinks.accessRoleId],
    references: [discordRoles.id],
  }),
  createdBy: one(discordUsers, {
    fields: [projectDiscordLinks.createdByDiscordUserId],
    references: [discordUsers.id],
  }),
}));

export const developerProjectMembershipsRelations = relations(developerProjectMemberships, ({ one }) => ({
  user: one(discordUsers, {
    fields: [developerProjectMemberships.discordUserId],
    references: [discordUsers.id],
  }),
  project: one(projects, {
    fields: [developerProjectMemberships.projectId],
    references: [projects.id],
  }),
  role: one(discordRoles, {
    fields: [developerProjectMemberships.roleId],
    references: [discordRoles.id],
  }),
  linkedCommitment: one(commitments, {
    fields: [developerProjectMemberships.linkedCommitmentId],
    references: [commitments.id],
  }),
}));

export const agreementThreadsRelations = relations(agreementThreads, ({ one }) => ({
  user: one(discordUsers, {
    fields: [agreementThreads.discordUserId],
    references: [discordUsers.id],
  }),
  project: one(projects, {
    fields: [agreementThreads.projectId],
    references: [projects.id],
  }),
  parentChannel: one(discordChannels, {
    fields: [agreementThreads.parentChannelId],
    references: [discordChannels.id],
  }),
  linkedCommitment: one(commitments, {
    fields: [agreementThreads.linkedCommitmentId],
    references: [commitments.id],
  }),
}));

export const discordMessageActivityDailyRelations = relations(discordMessageActivityDaily, ({ one }) => ({
  user: one(discordUsers, {
    fields: [discordMessageActivityDaily.discordUserId],
    references: [discordUsers.id],
  }),
  channel: one(discordChannels, {
    fields: [discordMessageActivityDaily.channelId],
    references: [discordChannels.id],
  }),
  project: one(projects, {
    fields: [discordMessageActivityDaily.projectId],
    references: [projects.id],
  }),
}));

export const opsRiskEventsRelations = relations(opsRiskEvents, ({ one }) => ({
  user: one(discordUsers, {
    fields: [opsRiskEvents.discordUserId],
    references: [discordUsers.id],
  }),
  project: one(projects, {
    fields: [opsRiskEvents.projectId],
    references: [projects.id],
  }),
  assignedReviewer: one(discordUsers, {
    fields: [opsRiskEvents.assignedReviewerDiscordUserId],
    references: [discordUsers.id],
  }),
}));

export const developerWarningsRelations = relations(developerWarnings, ({ one }) => ({
  user: one(discordUsers, {
    fields: [developerWarnings.discordUserId],
    references: [discordUsers.id],
  }),
  project: one(projects, {
    fields: [developerWarnings.projectId],
    references: [projects.id],
  }),
  issuedBy: one(discordUsers, {
    fields: [developerWarnings.issuedByDiscordUserId],
    references: [discordUsers.id],
  }),
}));

export const adminUsersRelations = relations(adminUsers, ({ one, many }) => ({
  user: one(discordUsers, {
    fields: [adminUsers.discordUserId],
    references: [discordUsers.id],
  }),
  projectAccess: many(adminUserProjectAccess),
}));

export const adminRoleProjectAccessRelations = relations(adminRoleProjectAccess, ({ one }) => ({
  project: one(projects, {
    fields: [adminRoleProjectAccess.projectId],
    references: [projects.id],
  }),
}));

export const adminUserProjectAccessRelations = relations(adminUserProjectAccess, ({ one }) => ({
  adminUser: one(adminUsers, {
    fields: [adminUserProjectAccess.discordUserId],
    references: [adminUsers.discordUserId],
  }),
  project: one(projects, {
    fields: [adminUserProjectAccess.projectId],
    references: [projects.id],
  }),
}));

export const paymentInitiationsRelations = relations(paymentInitiations, ({ one }) => ({
  commitment: one(commitments, {
    fields: [paymentInitiations.commitmentId],
    references: [commitments.id],
  }),
  project: one(projects, {
    fields: [paymentInitiations.projectId],
    references: [projects.id],
  }),
  hire: one(discordUsers, {
    fields: [paymentInitiations.hireDiscordUserId],
    references: [discordUsers.id],
  }),
}));
export const paymentRequests = pgTable("payment_requests", {
  id: uuid("id").primaryKey(),
  commitmentId: uuid("commitment_id").notNull(),
  payload: jsonb("payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});


/** Cached video context and durable automatic processing state. Never stores video bytes or API keys. */
export const discordVideoSummaries = pgTable("discord_video_summaries", {
  messageId: text("message_id").notNull().references(() => discordArchivedMessages.id, { onDelete: "cascade" }),
  attachmentId: text("attachment_id").notNull(), guildId: text("guild_id").notNull(), channelId: text("channel_id").notNull(),
  filename: text("filename").notNull(), status: text("status").notNull().default("pending"), fileName: text("file_name"),
  summary: jsonb("summary").$type<Record<string, unknown>>(), failures: integer("failures").notNull().default(0), lastError: text("last_error"),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => ({ pk: primaryKey({ columns: [t.messageId, t.attachmentId] }), pending: index("discord_video_summaries_pending_idx").on(t.nextAttemptAt,t.createdAt).where(sql`${t.status} IN ('pending','processing','retry')`) }));
export const discordVideoSummaryDaily = pgTable("discord_video_summary_daily", {
  day: date("day").primaryKey(), attempts: integer("attempts").notNull().default(0),
});


export const discordHiringApplicants=pgTable("discord_hiring_applicants",{
 threadId:text("thread_id").primaryKey(),guildId:text("guild_id").notNull(),parentId:text("parent_id").notNull(),threadName:text("thread_name").notNull(),displayName:text("display_name"),role:text("role"),status:text("status").notNull(),queued:boolean("queued").notNull().default(false),tier:integer("tier"),rating:integer("rating"),archived:boolean("archived").notNull().default(false),observedAt:timestamp("observed_at",{withTimezone:true}).notNull().defaultNow(),
},t=>({queueRole:index("hiring_queue_role_idx").on(t.guildId,t.queued,t.role,t.rating),tierCheck:check("hiring_tier_check",sql`${t.tier} BETWEEN 1 AND 3`),ratingCheck:check("hiring_rating_check",sql`${t.rating} BETWEEN 1 AND 10`)}));
export const discordApplicantNotes=pgTable("discord_applicant_notes",{
 id:uuid("id").primaryKey(),threadId:text("thread_id").notNull().references(()=>discordHiringApplicants.threadId),note:text("note").notNull(),reason:text("reason").notNull(),authorLabel:text("author_label").notNull().default("Forestly MCP owner"),createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
},t=>({thread:index("hiring_notes_thread_idx").on(t.threadId,t.createdAt,t.id)}));

/** Advertising delivery attribution is deliberately separate from commitments, payments and caps. */
export const advertisingBudgets = pgTable("advertising_budgets", {
  id: uuid("id").defaultRandom().primaryKey(),
  studioId: uuid("studio_id").notNull().unique().references(() => studios.id, { onDelete: "restrict" }),
  name: text("name").notNull().default("Advertising"), notes: text("notes"),
  expenseProjectId: uuid("expense_project_id").unique().references(() => projects.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const advertisingGameMappings = pgTable("advertising_game_mappings", {
  sourceAccountId: text("source_account_id").notNull(), universeId: text("universe_id").notNull(),
  studioId: uuid("studio_id").references(() => studios.id, { onDelete: "restrict" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  label: text("label").notNull(), updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  pk: primaryKey({ columns: [t.sourceAccountId, t.universeId] }),
  projectStudio: check("advertising_mapping_project_studio", sql`${t.projectId} IS NULL OR ${t.studioId} IS NOT NULL`),
  universe: check("advertising_mapping_universe", sql`${t.universeId} ~ '^[0-9]+$'`),
}));
export const reportedAdSpend = pgTable("reported_ad_spend", {
  id: uuid("id").defaultRandom().primaryKey(), sourceAccountId: text("source_account_id").notNull(),
  campaignId: text("campaign_id").notNull(), campaignName: text("campaign_name").notNull().default(""), universeId: text("universe_id").notNull(),
  reportDate: date("report_date").notNull(), amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: text("currency").notNull(), reportView: text("report_view").notNull(), fundingLabel: text("funding_label").notNull().default("Unknown"),
  sourceFilename: text("source_filename").notNull(), importedBy: text("imported_by").notNull(), revision: integer("revision").notNull().default(1),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  identity: uniqueIndex("reported_ad_spend_identity").on(t.sourceAccountId, t.campaignId, t.reportDate, t.currency, t.reportView),
  gameDate: index("reported_ad_spend_game_date_idx").on(t.sourceAccountId, t.universeId, t.reportDate),
  amount: check("reported_ad_spend_amount_check", sql`${t.amount} >= 0`),
  currency: check("reported_ad_spend_currency_check", sql`${t.currency} IN ('USD','Ad Credit')`),
  view: check("reported_ad_spend_report_view_check", sql`${t.reportView} IN ('Default','AllUsers')`),
  funding: check("reported_ad_spend_funding_label_check", sql`${t.fundingLabel} = 'Unknown'`),
  revision: check("reported_ad_spend_revision_check", sql`${t.revision} > 0`),
  universe: check("reported_ad_spend_universe", sql`${t.universeId} ~ '^[0-9]+$'`),
}));
export const financeReconciliationBaselines = pgTable("finance_reconciliation_baselines", {
  key: text("key").primaryKey(), studioId: uuid("studio_id").notNull().references(() => studios.id, { onDelete: "restrict" }),
  cutoffAt: date("cutoff_date").notNull(), agreedPosition: text("agreed_position").notNull(), sourceUrl: text("source_url"),
  sourceMessages: jsonb("source_messages").$type<Array<Record<string, unknown>>>().notNull().default([]),
  openingBankBalance: numeric("opening_bank_balance", { precision: 14, scale: 2 }), notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const paymentFundingDetails = pgTable("payment_funding_details", {
  paymentId: uuid("payment_id").primaryKey().references(() => payments.id, { onDelete: "cascade" }),
  paidBy: text("paid_by").notNull(), accountLabel: text("account_label"), evidence: text("evidence"), notes: text("notes"), updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`date_trunc('milliseconds',clock_timestamp())`),
}, t => ({ paidBy: check("payment_funding_details_paid_by_check", sql`${t.paidBy} IN ('business','coffee','loddy','other','unknown')`) }));

/** Planning only: a schedule never creates a commitment, payment, or budget allocation. */
export const overheadSchedules = pgTable("overhead_schedules", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "restrict" }),
  commitmentId: uuid("commitment_id").references(() => commitments.id, { onDelete: "set null" }),
  name: text("name").notNull(), amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: text("currency").notNull(), cadence: text("cadence").notNull(),
  startsOn: date("starts_on").notNull(), endsOn: date("ends_on"), active: boolean("active").notNull().default(true),
  sourceEvidence: text("source_evidence").notNull(), notes: text("notes"), updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`date_trunc('milliseconds',clock_timestamp())`),
}, t => ({
  amount: check("overhead_schedule_amount", sql`${t.amount} > 0`),
  currency: check("overhead_schedule_currency", sql`${t.currency} IN ('USD','ROBUX')`),
  cadence: check("overhead_schedule_cadence", sql`${t.cadence} IN ('monthly','quarterly','yearly')`),
  dates: check("overhead_schedule_dates", sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`),
  activeCommitment: uniqueIndex("overhead_schedule_active_commitment").on(t.commitmentId).where(sql`${t.active} AND ${t.commitmentId} IS NOT NULL`),
  activeName: uniqueIndex("overhead_schedule_active_name").on(t.projectId, sql`lower(trim(${t.name}))`).where(sql`${t.active}`),
}));

/** Original game attribution survives moving the real expense into the studio Advertising ledger. */
export const advertisingCommitmentAttributions = pgTable("advertising_commitment_attributions", {
  commitmentId: uuid("commitment_id").primaryKey().references(() => commitments.id, { onDelete: "cascade" }),
  gameProjectId: uuid("game_project_id").references(() => projects.id, { onDelete: "restrict" }),
  universeId: text("universe_id"), sourceAccountId: text("source_account_id"), evidence: text("evidence").notNull(),
  createdBy: text("created_by").notNull(), updatedBy: text("updated_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => ({ universe: check("advertising_attribution_universe", sql`${t.universeId} IS NULL OR ${t.universeId} ~ '^[0-9]+$'`), evidence: check("advertising_attribution_evidence", sql`length(trim(${t.evidence})) > 0`) }));

/** Statement evidence only; no automatic financial payment creation. */
export const bankReconciliationAccounts = pgTable("bank_reconciliation_accounts", {
  key: text("key").primaryKey(), label: text("label").notNull(), currency: text("currency").notNull().default("USD"),
  cutoffDate: date("cutoff_date").notNull(), openingBalance: numeric("opening_balance", {precision:14,scale:2}).notNull(),
  verifiedBalance: numeric("verified_balance", {precision:14,scale:2}).notNull(), asOfDate: date("as_of_date").notNull(),
  balanceEvidence: text("balance_evidence").notNull(), openingEvidence: text("opening_evidence").notNull(), notes: text("notes"),
  updatedBy: text("updated_by").notNull(), updatedAt: timestamp("updated_at",{withTimezone:true}).notNull().default(sql`date_trunc('milliseconds',clock_timestamp())`),
});
export const bankTransactions = pgTable("bank_transactions", {
  id: uuid("id").defaultRandom().primaryKey(), accountKey: text("account_key").notNull().references(()=>bankReconciliationAccounts.key,{onDelete:"restrict"}),
  fingerprint: text("fingerprint").notNull(), bookedDate: date("booked_date").notNull(), description: text("description").notNull(),
  amount: numeric("amount",{precision:14,scale:2}).notNull(), bankReference: text("bank_reference"),
  sourceFilename: text("source_filename").notNull(), sourceHash: text("source_hash").notNull(),
  reviewStatus: text("review_status").notNull().default("unreviewed"), category: text("category").notNull().default("unclassified"),
  reviewNotes: text("review_notes"), reviewEvidence: text("review_evidence"), reviewedBy: text("reviewed_by"),
  importedAt: timestamp("imported_at",{withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at",{withTimezone:true}).notNull().default(sql`date_trunc('milliseconds',clock_timestamp())`),
},t=>({identity:uniqueIndex("bank_transactions_identity").on(t.accountKey,t.fingerprint),accountDate:index("bank_transactions_account_date").on(t.accountKey,t.bookedDate)}));
export const bankPaymentMatches = pgTable("bank_payment_matches", {
  bankTransactionId: uuid("bank_transaction_id").notNull().references(()=>bankTransactions.id,{onDelete:"restrict"}),
  paymentId: uuid("payment_id").notNull().references(()=>payments.id,{onDelete:"restrict"}),
  allocatedAmount: numeric("allocated_amount",{precision:14,scale:2}).notNull(), status: text("status").notNull(),
  evidence: text("evidence").notNull(), notes: text("notes"), updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at",{withTimezone:true}).notNull().default(sql`date_trunc('milliseconds',clock_timestamp())`),
},t=>({pk:primaryKey({columns:[t.bankTransactionId,t.paymentId]})}));

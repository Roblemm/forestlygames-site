import { amountToUsd, isRobux as isRobuxCurrency } from "@/lib/budget/currency";
import { formatNativeMoney } from "@/lib/format-money";
import { allowsTrubooTeamsCommands } from "@/lib/truboo-servers";
import { createHash } from "node:crypto";
import { mutatePayment, paymentVersion, type PaymentValues } from "@/lib/budget/payment-mutations";
﻿import { after } from "next/server";
import { revalidatePath } from "next/cache";
import nacl from "tweetnacl";

import { isDiscordAdminUser } from "@/auth";
import { getDb } from "@/db";
import {
  commitments,
  developerProjectMemberships,
  discordBotSettings,
  discordChannels,
  discordRoles,
  discordSyncState,
  discordUsers,
  openRoles,
  payments,
  paymentInitiations,
  projectActivityLog,
  projectDiscordLinks,
  projects,
  studios,
} from "@/db/schema";
import {
  getAgreementNeedsReview,
  getDueSoon,
  getDiscordBudgetProjects,
  getDiscordCommitments,
  getDiscordProjectPanel,
  getGmgKpis,
  getHireableProjectsForStudio,
  getLedgerAccounts,
  getLedgerAccountUtilization,
  getOpenCommitmentsForProject,
  getPayableProjectsForStudio,
  getPendingPaymentsForDiscord,
  getProjectBudgetPressure,
  getProjectById,
  getResourceLines,
  getRobuxToUsdRate,
  getStudioDetail,
  getStudioOverviews,
  nextCommitmentPublicCode,
  toNumber,
  type DueObligation,
  type GmgKpis,
  type OpenCommitmentRow,
  type StudioOverview,
  type DiscordCommitmentListRow,
  type DiscordProjectCommitmentRow,
} from "@/lib/budget/queries";
import { syncCommitmentPaidStatusFromLedger } from "@/lib/budget/payment-ledger";
import {
  composeDiscordCommitmentLabel,
  describeDiscordCommitmentIdentity,
  parseCommitmentPersonSlot,
} from "@/lib/commitment-person-slot";
import {
  ANSI,
  ansiBlock,
  ansiTable,
  clip,
  coloredBar,
  coloredBarNoPercent,
  stackedBarWithLegend,
  daysUntil,
  flag,
  fmtCompactUsd,
  heroNumber,
  paint,
  relTs,
  shortCalendar,
} from "@/server/discord/visuals";
import {
  formatDiscordProjectLabel,
  paginateDiscordProjects,
  formatCommitmentListItem,
  sortProjectsByAdminOrder,
  sortDiscordProjects,
  type DiscordCommitmentListItem,
  type DiscordBudgetProject,
} from "@/server/discord/budget-commands";
import { sendPublicBotMessage } from "@/server/discord/public-bot-log";
import {
  authorizeOnboardingComponent,
  buildAgreementTermsModal,
  onboardingAddMemberPromptPayload,
  formatOnboardingErrorMessage,
  handleAgreementTermsSubmit,
  handleOnboardingCommand,
  isOnboardingCommandName,
  isManagerOrOwner,
  isOwner,
  runOnboardingComponent,
  type RawInteraction,
} from "@/server/discord/onboarding";
import { formatUsd } from "@/lib/format-money";
import { and, desc, eq, gte, ilike, inArray, isNull, notInArray } from "drizzle-orm";

export const runtime = "nodejs";

const EPHEMERAL = 64;
const COLOR_FOREST = 0x5fca94;
const COLOR_CANOPY = 0x38a872;
const COLOR_GOLD = 0xd4a254;
const COLOR_AZURE = 0x6a7cff;
const COLOR_DANGER = 0xd95f5f;
const COLOR_PartnerStudio = 0xe14242;
const COLOR_PartnerStudio_DEEP = 0xb91c1c;
const EMBED_FOOTER = "ForestlyGames budget ops";

const ASSET_PANEL_THUMB = "/brand/mascot-smile.png";
const ASSET_FOREST_MARK = "/brand/fg-forest-mark.png";
const ASSET_LOGO = "/brand/fg-logo.png";
const ASSET_GAMES_ICON = "/brand/forestlygames-discord.png";
const ASSET_DEVS_ICON = "/brand/forestlydevs-discord.png";
const ASSET_FOOTER_ICON = "/brand/forestlygames-discord.png";

const RESPONSE_CHANNEL_MESSAGE = 4;
const RESPONSE_DEFERRED_CHANNEL_MESSAGE = 5;
const RESPONSE_DEFERRED_UPDATE_MESSAGE = 6;
const RESPONSE_UPDATE_MESSAGE = 7;
const RESPONSE_MODAL = 9;

const BTN_PRIMARY = 1;
const BTN_SECONDARY = 2;
const BTN_SUCCESS = 3;

const TEXT_INPUT_SHORT = 1;
const TEXT_INPUT_PARAGRAPH = 2;

const STRING_SELECT = 3;

const MODAL_PAY_PREFIX = "m:pay:";
const MODAL_HIRE_PREFIX = "m:hire:";
const MODAL_PROJECT_ADD_PREFIX = "m:project:add:";
const MODAL_PROJECT_EDIT_PREFIX = "m:project:edit:";
const MODAL_COMMITMENTS_SEARCH_PREFIX = "m:commitments:search:";
const MODAL_INITIATE_DETAILS_PREFIX = "m:initiate:details:";
const OWNER_MENTION_ROLE_ID = process.env.ONBOARDING_OWNER_MENTION_ROLE_ID ?? "000000000000000000";
const PENDING_BOARD_CHANNEL_ID = "000000000000000000";

const PAY_METHOD_MANUAL = "__manual__";
const HIRE_NEW_COMMITMENT = "__new__";

const HIRE_CURRENCIES = ["USD", "ROBUX"] as const;
type HireCurrency = (typeof HIRE_CURRENCIES)[number];
type HireCommitmentType = "person_hire" | "budget_item";

type HireReviewDefault = "needs_review" | "review_done";

type HireOpenRoleChoice = {
  id: string;
  role: string;
  reservedUsd: number;
};

type HireTypeSelection = {
  commitmentType: HireCommitmentType;
  reviewDefault: HireReviewDefault;
};

type DiscordEmbed = {
  title?: string;
  description?: string;
  color?: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  footer?: { text: string; icon_url?: string };
  timestamp?: string;
  thumbnail?: { url: string };
  image?: { url: string };
  author?: { name: string; icon_url?: string };
};

type ViewCtx = {
  requestId?: string;
  assetBase: string | null;
  /** Discord user id of the caller; used for `<@uid>` mentions in panel cards. */
  userId: string | null;
  channelId?: string | null;
};

type PendingPaymentRow = Awaited<ReturnType<typeof getPendingPaymentsForDiscord>>[number];

type PendingCommitmentRow = PendingPaymentRow & {
  amount: number;
};

type DiscordButton = {
  type: 2;
  style: number;
  label: string;
  custom_id?: string;
  url?: string;
  emoji?: { name: string };
  disabled?: boolean;
};

type DiscordSelectOption = {
  label: string;
  value: string;
  description?: string;
  emoji?: { name: string };
  default?: boolean;
};

type DiscordStringSelect = {
  type: 3;
  custom_id: string;
  placeholder?: string;
  min_values?: number;
  max_values?: number;
  options: DiscordSelectOption[];
  disabled?: boolean;
};

type DiscordUserSelect = {
  type: 5;
  custom_id: string;
  placeholder?: string;
  min_values?: number;
  max_values?: number;
  disabled?: boolean;
};

type DiscordActionRow = {
  type: 1;
  components: Array<DiscordButton | DiscordStringSelect | DiscordUserSelect>;
};

type DiscordTextInput = {
  type: 4;
  custom_id: string;
  label: string;
  style: typeof TEXT_INPUT_SHORT | typeof TEXT_INPUT_PARAGRAPH;
  min_length?: number;
  max_length?: number;
  required?: boolean;
  value?: string;
  placeholder?: string;
};

type DiscordModalActionRow = {
  type: 1;
  components: DiscordTextInput[];
};

type DiscordModalPayload = {
  custom_id: string;
  title: string;
  components: DiscordModalActionRow[];
};

type DiscordPayload = {
  content?: string;
  embeds?: DiscordEmbed[];
  components?: DiscordActionRow[];
  flags?: number;
  allowed_mentions?: { users?: string[]; roles?: string[]; parse?: string[] };
};

type DiscordInteraction = {
  type: number;
  id: string;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: { user?: { id: string }; roles?: string[] };
  user?: { id: string };
  data?: {
    name?: string;
    custom_id?: string;
    values?: string[];
    component_type?: number;
    options?: Array<{ name: string; type: number; value?: string | number; options?: unknown[] }>;
    components?: Array<{
      type: number;
      components?: Array<{ type: number; custom_id?: string; value?: string }>;
    }>;
  };
};

type DiscordCommandOption = {
  name: string;
  type: number;
  value?: string | number;
  options?: DiscordCommandOption[];
};

function verifyRequest(publicKey: string, signature: string, timestamp: string, body: string): boolean {
  try {
    const pk = Buffer.from(publicKey, "hex");
    const sig = Buffer.from(signature, "hex");
    const msg = Buffer.concat([Buffer.from(timestamp), Buffer.from(body)]);
    return nacl.sign.detached.verify(msg, sig, pk);
  } catch {
    return false;
  }
}

function discordUserId(i: DiscordInteraction): string | null {
  return i.member?.user?.id ?? i.user?.id ?? null;
}

function getAssetBase(request: Request): string | null {
  const envBase = (process.env.PUBLIC_SITE_URL ?? process.env.AUTH_URL ?? "").trim().replace(/\/$/, "");
  if (envBase.startsWith("https://")) return envBase;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const proto = request.headers.get("x-forwarded-proto") ?? "https";
  if (!host || host.startsWith("localhost") || host.startsWith("127.")) return null;
  return `${proto}://${host}`;
}

function assetUrl(ctx: ViewCtx, path: string): string | undefined {
  if (!ctx.assetBase) return undefined;
  return `${ctx.assetBase}${path}`;
}

function makeEmbed(ctx: ViewCtx, input: DiscordEmbed): DiscordEmbed {
  const footerIcon = assetUrl(ctx, ASSET_FOOTER_ICON);
  return {
    color: COLOR_FOREST,
    timestamp: new Date().toISOString(),
    footer: { text: EMBED_FOOTER, ...(footerIcon ? { icon_url: footerIcon } : {}) },
    ...input,
  };
}

function thumbnail(ctx: ViewCtx, path: string): { thumbnail: { url: string } } | object {
  const url = assetUrl(ctx, path);
  return url ? { thumbnail: { url } } : {};
}

function author(ctx: ViewCtx, name: string, iconPath?: string): { author: DiscordEmbed["author"] } | object {
  const icon = iconPath ? assetUrl(ctx, iconPath) : undefined;
  return { author: { name, ...(icon ? { icon_url: icon } : {}) } };
}

function optionMap(interaction: DiscordInteraction): Record<string, string | number | undefined> {
  return Object.fromEntries((interaction.data?.options ?? []).map((o) => [o.name, o.value]));
}

function optionNumber(interaction: DiscordInteraction, name: string, fallback: number): number {
  const value = optionMap(interaction)[name];
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function optionString(interaction: DiscordInteraction, name: string): string {
  const value = optionMap(interaction)[name];
  return typeof value === "string" ? value : value != null ? String(value) : "";
}

function parseUsdInput(value: string): string | null {
  const amount = Number.parseFloat(value.replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return amount.toFixed(2);
}

function optionUsd(interaction: DiscordInteraction, name: string): number | null {
  const raw = optionMap(interaction)[name];
  if (raw == null || raw === "") return null;
  const parsed = parseUsdInput(String(raw));
  return parsed ? Number(parsed) : null;
}

function button(opts: { id: string; label: string; style?: number; emoji?: string; disabled?: boolean }): DiscordButton {
  return {
    type: 2,
    style: opts.style ?? BTN_SECONDARY,
    label: opts.label,
    custom_id: opts.id,
    ...(opts.emoji ? { emoji: { name: opts.emoji } } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
  };
}

function row(...components: Array<DiscordButton | DiscordStringSelect | DiscordUserSelect>): DiscordActionRow {
  return { type: 1, components };
}

function stringSelect(opts: {
  id: string;
  placeholder?: string;
  options: DiscordSelectOption[];
  disabled?: boolean;
}): DiscordStringSelect {
  return {
    type: STRING_SELECT,
    custom_id: opts.id,
    placeholder: opts.placeholder,
    options: opts.options.slice(0, 25),
    ...(opts.disabled ? { disabled: true } : {}),
  };
}

function selectRow(select: DiscordStringSelect): DiscordActionRow {
  return { type: 1, components: [select] };
}

function interactionValues(interaction: DiscordInteraction): string[] {
  return interaction.data?.values ?? [];
}

function interactionFirstValue(interaction: DiscordInteraction): string {
  return interactionValues(interaction)[0] ?? "";
}

/** Safely truncate a string for Discord select menu labels (max 100 chars). */
function clipLabel(value: string, max = 100): string {
  return clip(value, max);
}

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.trim());
}

async function loadCommitmentByPublicCodeOrId(commitmentKey: string) {
  const key = commitmentKey.trim();
  if (!key) return null;

  const db = getDb();
  if (isUuidLike(key)) {
    const [commitment] = await db
      .select()
      .from(commitments)
      .where(eq(commitments.id, key))
      .limit(1);
    return commitment ?? null;
  }

  const [commitment] = await db
    .select()
    .from(commitments)
    .where(eq(commitments.publicCode, key.toUpperCase()))
    .limit(1);
  return commitment ?? null;
}

function isHireCurrency(value: string): value is HireCurrency {
  return (HIRE_CURRENCIES as readonly string[]).includes(value);
}

function parseHireCommitmentType(value: string): HireCommitmentType | null {
  return value === "person_hire" || value === "budget_item" ? value : null;
}

function parseHireReviewDefault(value: string): HireReviewDefault {
  return value === "review_done" ? "review_done" : "needs_review";
}

function hireReviewNeedsReview(value: HireReviewDefault): boolean {
  return value !== "review_done";
}

function buildHireCommitmentChoiceValue(openRoleId: string | null): string {
  return openRoleId ? openRoleId.trim() : "n";
}

function parseHireCommitmentChoiceValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "n" || trimmed === HIRE_NEW_COMMITMENT) return null;
  return trimmed;
}

function hireTypeSelectionValue(type: HireCommitmentType, review: HireReviewDefault): string {
  return `${type === "person_hire" ? "p" : "b"}:${review === "needs_review" ? "r" : "d"}`;
}

function parseHireTypeSelection(value: string): HireTypeSelection | null {
  const [typeRaw, reviewRaw] = value.split(":");
  const commitmentType =
    typeRaw === "p" ? "person_hire" : typeRaw === "b" ? "budget_item" : parseHireCommitmentType(typeRaw ?? "");
  if (!commitmentType) return null;
  const reviewDefault =
    reviewRaw === "r" ? "needs_review" : reviewRaw === "d" ? "review_done" : parseHireReviewDefault(reviewRaw ?? "");
  return { commitmentType, reviewDefault };
}

function buildHireModalCustomId(args: {
  projectId: string;
  currency: HireCurrency;
  openRoleId: string | null;
  commitmentType: HireCommitmentType;
  reviewDefault: HireReviewDefault;
}): string {
  return `${MODAL_HIRE_PREFIX}${args.projectId}:${args.currency}:${buildHireCommitmentChoiceValue(args.openRoleId)}:${args.commitmentType === "person_hire" ? "p" : "b"}:${args.reviewDefault === "needs_review" ? "r" : "d"}`;
}

function parseHireModalCustomId(customId: string): {
  projectId: string;
  currency: HireCurrency | null;
  openRoleId: string | null;
  commitmentType: HireCommitmentType | null;
  reviewDefault: HireReviewDefault | null;
} {
  const rest = customId.slice(MODAL_HIRE_PREFIX.length).split(":");
  const projectId = (rest[0] ?? "").trim();
  const currencyRaw = (rest[1] ?? "USD").toUpperCase();
  const selection = parseHireTypeSelection(`${rest[3] ?? ""}:${rest[4] ?? ""}`);
  return {
    projectId,
    currency: isHireCurrency(currencyRaw) ? currencyRaw : null,
    openRoleId: parseHireCommitmentChoiceValue(rest[2] ?? ""),
    commitmentType: selection?.commitmentType ?? null,
    reviewDefault: selection?.reviewDefault ?? null,
  };
}

async function getOpenHireRoles(projectId: string): Promise<HireOpenRoleChoice[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: openRoles.id,
      role: openRoles.role,
      reservedUsd: openRoles.reservedUsd,
    })
    .from(openRoles)
    .where(and(eq(openRoles.projectId, projectId), eq(openRoles.status, "Open"), isNull(openRoles.filledByCommitmentId)))
    .orderBy(openRoles.createdAt);

  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    reservedUsd: toNumber(row.reservedUsd),
  }));
}

async function getHireOpenRole(projectId: string, openRoleId: string | null): Promise<HireOpenRoleChoice | null> {
  if (!openRoleId) return null;
  const rows = await getOpenHireRoles(projectId);
  return rows.find((row) => row.id === openRoleId) ?? null;
}

type CommitmentsPanelStatus = "ALL" | "NEEDS_REVIEW" | "APPROVED" | "PLANNED" | "PAID" | "PENDING" | "CANCELLED";

type CommitmentsPanelState = {
  page: number;
  status: CommitmentsPanelStatus;
  search: string;
  projectId: string | null;
};

function defaultCommitmentsPanelState(): CommitmentsPanelState {
  return {
    page: 0,
    status: "ALL",
    search: "",
    projectId: null,
  };
}

function parseCommitmentsPanelStatus(value: string): CommitmentsPanelStatus {
  return value === "NEEDS_REVIEW"
    || value === "APPROVED"
    || value === "PLANNED"
    || value === "PAID"
    || value === "PENDING"
    || value === "CANCELLED"
    ? value
    : "ALL";
}

function normalizeCommitmentsPanelState(
  input?: Partial<CommitmentsPanelState> | null,
): CommitmentsPanelState {
  const base = defaultCommitmentsPanelState();
  return {
    page: Math.max(0, Math.trunc(input?.page ?? base.page)),
    status: parseCommitmentsPanelStatus(input?.status ?? base.status),
    search: String(input?.search ?? base.search).trim().slice(0, 60),
    projectId: input?.projectId?.trim() ? input.projectId.trim() : null,
  };
}

async function getAdminOrderedProjects(): Promise<DiscordBudgetProject[]> {
  return sortDiscordProjects(await getDiscordBudgetProjects());
}

async function sortWizardProjectsInAdminOrder<T extends { id: string }>(projectsList: T[]): Promise<T[]> {
  const orderedIds = (await getAdminOrderedProjects()).map((project) => project.id);
  return sortProjectsByAdminOrder(projectsList, orderedIds);
}

function canMarkCommitmentPending(status: string, remaining: number): boolean {
  return (status === "APPROVED" || status === "PLANNED") && remaining > 0.005;
}

function commitmentSessionKey(sessionKey: string): string {
  return `commitments:session:${sessionKey}`;
}

async function loadCommitmentsPanelState(sessionKey: string): Promise<CommitmentsPanelState | null> {
  if (!sessionKey) return null;
  const db = getDb();
  const [row] = await db
    .select({ metadata: discordSyncState.metadata })
    .from(discordSyncState)
    .where(eq(discordSyncState.key, commitmentSessionKey(sessionKey)))
    .limit(1);
  if (!row?.metadata) return null;
  return normalizeCommitmentsPanelState(row.metadata as Partial<CommitmentsPanelState>);
}

async function saveCommitmentsPanelState(sessionKey: string, state: CommitmentsPanelState): Promise<void> {
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (!sessionKey || !guildId) return;
  const db = getDb();
  await db
    .insert(discordSyncState)
    .values({
      key: commitmentSessionKey(sessionKey),
      guildId,
      scope: "commitments_session",
      metadata: normalizeCommitmentsPanelState(state) as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordSyncState.key,
      set: {
        metadata: normalizeCommitmentsPanelState(state) as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });
}

async function createCommitmentsPanelSession(initial?: Partial<CommitmentsPanelState>): Promise<string | null> {
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (!guildId) return null;
  const sessionKey = Date.now().toString(36);
  await saveCommitmentsPanelState(sessionKey, normalizeCommitmentsPanelState(initial));
  return sessionKey;
}

function parseUsdAmount(value: string): number | null {
  const parsed = Number.parseFloat(value.replace(/[,$\s]/g, ""));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function parseRobuxAmount(value: string): number | null {
  const parsed = Number.parseFloat(value.replace(/[R$,\s]/g, ""));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed);
}

function fmtRobux(amount: number): string {
  return `R$${Math.round(amount).toLocaleString("en-US")}`;
}

function commitmentDisplayRemaining(c: OpenCommitmentRow): { text: string; native: number } {
  return { text: formatNativeMoney(c.remainingNative, c.currency), native: c.remainingNative };
}

function commitmentDisplayAmount(c: OpenCommitmentRow): string {
  return formatNativeMoney(c.amountNative, c.currency);
}

function textInput(opts: {
  id: string;
  label: string;
  style?: typeof TEXT_INPUT_SHORT | typeof TEXT_INPUT_PARAGRAPH;
  required?: boolean;
  placeholder?: string;
  value?: string;
  minLength?: number;
  maxLength?: number;
}): DiscordModalActionRow {
  return {
    type: 1,
    components: [
      {
        type: 4,
        custom_id: opts.id,
        label: opts.label,
        style: opts.style ?? TEXT_INPUT_SHORT,
        required: opts.required ?? true,
        ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
        ...(opts.value ? { value: opts.value } : {}),
        ...(opts.minLength ? { min_length: opts.minLength } : {}),
        ...(opts.maxLength ? { max_length: opts.maxLength } : {}),
      },
    ],
  };
}

function modalResponse(data: DiscordModalPayload) {
  return Response.json({ type: RESPONSE_MODAL, data });
}

function updateMessageResponse(payload: DiscordPayload) {
  return Response.json({ type: RESPONSE_UPDATE_MESSAGE, data: sanitizePayload(payload) });
}

function ephemeralMessageResponse(payload: DiscordPayload) {
  return Response.json({
    type: RESPONSE_CHANNEL_MESSAGE,
    data: sanitizePayload({ ...payload, flags: EPHEMERAL }),
  });
}

function modalValues(interaction: DiscordInteraction): Record<string, string> {
  const values: Record<string, string> = {};
  for (const row of interaction.data?.components ?? []) {
    for (const component of row.components ?? []) {
      if (component.custom_id) values[component.custom_id] = component.value ?? "";
    }
  }
  return values;
}

/* ---------- wizard primitives ---------- */

type WizardField = {
  name: string;
  value: string;
  inline?: boolean;
};

type WizardOpts = {
  ctx: ViewCtx;
  flow: "hire" | "pay";
  step: number;
  totalSteps: number;
  title: string;
  prompt: string;
  state: WizardField[];
  color?: number;
};

function wizardEmbed(opts: WizardOpts): DiscordEmbed {
  const headerIcon = opts.flow === "pay" ? ASSET_GAMES_ICON : ASSET_DEVS_ICON;
  const accent =
    opts.color ?? (opts.flow === "pay" ? COLOR_GOLD : COLOR_AZURE);
  return makeEmbed(opts.ctx, {
    ...author(
      opts.ctx,
      opts.flow === "pay" ? "Record a payment" : "Create a commitment",
      headerIcon,
    ),
    title: opts.title,
    description: [
      `**Step ${opts.step} of ${opts.totalSteps}** · ${opts.prompt}`,
      opts.ctx.userId ? `Started by <@${opts.ctx.userId}> · ${relTs(new Date())}` : relTs(new Date()),
    ].join("\n"),
    color: accent,
    fields: opts.state,
    ...thumbnail(opts.ctx, ASSET_PANEL_THUMB),
  });
}

function wizardNotChosen(): string {
  return "_Pending…_";
}

function wizardNavRow(opts: {
  flow: "hire" | "pay";
  back?: { id: string; label: string };
  extras?: DiscordButton[];
}): DiscordActionRow {
  const buttons: DiscordButton[] = [];
  if (opts.back) {
    buttons.push(
      button({ id: opts.back.id, label: opts.back.label, style: BTN_SECONDARY, emoji: "⬅️" }),
    );
  }
  buttons.push(
    button({ id: `${opts.flow}:cancel`, label: "Cancel", style: BTN_SECONDARY, emoji: "❌" }),
  );
  buttons.push(
    button({
      id: `${opts.flow}:restart`,
      label: "Start over",
      style: BTN_SECONDARY,
      emoji: "🔄",
    }),
  );
  if (opts.extras) buttons.push(...opts.extras);
  return row(...buttons);
}

function wizardErrorPayload(
  ctx: ViewCtx,
  flow: "hire" | "pay",
  title: string,
  description: string,
): DiscordPayload {
  return {
    embeds: [
      makeEmbed(ctx, {
        ...author(ctx, flow === "pay" ? "Record a payment" : "Create a commitment", ASSET_FOOTER_ICON),
        title,
        description,
        color: COLOR_DANGER,
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
    ],
    components: [
      row(
        button({ id: `${flow}:restart`, label: "Start over", style: BTN_PRIMARY, emoji: "🔄" }),
        button({ id: "v:panel", label: "Admin panel", style: BTN_SECONDARY, emoji: "🌲" }),
      ),
    ],
  };
}

function wizardCanceledPayload(ctx: ViewCtx, flow: "hire" | "pay"): DiscordPayload {
  const isPay = flow === "pay";
  return {
    embeds: [
      makeEmbed(ctx, {
        ...author(ctx, isPay ? "Record a payment" : "Create a commitment", ASSET_FOOTER_ICON),
        title: `❌  ${isPay ? "Payment" : "Hire"} wizard canceled`,
        description: "No changes were made.",
        color: COLOR_GOLD,
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
    ],
    components: [
      row(
        button({ id: `${flow}:restart`, label: "Start again", style: BTN_PRIMARY, emoji: "🔄" }),
        button({ id: "v:panel", label: "Admin panel", style: BTN_SECONDARY, emoji: "🌲" }),
      ),
    ],
  };
}

/* ---------- /hire wizard ---------- */

async function hireStudioStep(ctx: ViewCtx): Promise<DiscordPayload> {
  const studios = await getStudioOverviews();
  if (studios.length === 0) {
    return wizardErrorPayload(ctx, "hire", "No studios", "There are no studios configured to commit against.");
  }
  const options: DiscordSelectOption[] = studios.slice(0, 25).map((s) => ({
    label: clipLabel(s.name, 90),
    value: s.slug,
    description: clipLabel(
      s.budgetPolicy === "hard_cap"
        ? `Hard cap ${fmtCompactUsd(s.cap)} · ${s.projectCount} project${s.projectCount === 1 ? "" : "s"}`
        : `Flexible · ${s.projectCount} project${s.projectCount === 1 ? "" : "s"}`,
      95,
    ),
    emoji: { name: s.slug === "gmg" ? "🔥" : s.budgetPolicy === "hard_cap" ? "🌳" : "🌿" },
  }));

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "hire",
        step: 1,
        totalSteps: 4,
        title: "🪶  Hire · Pick a studio",
        prompt: "Choose the studio that will own this commitment.",
        state: [
          { name: "Studio", value: wizardNotChosen(), inline: true },
          { name: "Project", value: wizardNotChosen(), inline: true },
          { name: "Currency", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: "hire:next_studio", placeholder: "Pick a studio…", options })),
      wizardNavRow({ flow: "hire" }),
    ],
  };
}

async function hireProjectStep(ctx: ViewCtx, studioSlug: string): Promise<DiscordPayload> {
  const [studios, projectsList] = await Promise.all([
    getStudioOverviews(studioSlug),
    getHireableProjectsForStudio(studioSlug),
  ]);
  const studio = studios[0];
  const orderedProjects = await sortWizardProjectsInAdminOrder(projectsList);
  if (!studio) {
    return wizardErrorPayload(ctx, "hire", "Studio not found", `No studio exists with slug \`${studioSlug}\`.`);
  }
  if (orderedProjects.length === 0) {
    return {
      embeds: [
        wizardEmbed({
          ctx,
          flow: "hire",
          step: 2,
          totalSteps: 4,
          title: "🪶  Hire · No hireable projects",
          prompt: `${studio.name} has no active or Updating projects.`,
          state: [
            { name: "Studio", value: `✓ ${studio.name}`, inline: true },
            { name: "Project", value: "_None available_", inline: true },
            { name: "Currency", value: wizardNotChosen(), inline: true },
          ],
          color: COLOR_GOLD,
        }),
      ],
      components: [
        wizardNavRow({ flow: "hire", back: { id: "hire:to_studio", label: "Back" } }),
      ],
    };
  }

  const options: DiscordSelectOption[] = orderedProjects.slice(0, 25).map((p) => ({
    label: clipLabel(p.isOverhead ? `${p.name} (Overhead)` : p.name, 90),
    value: p.id,
    description: clipLabel(
      p.remainingBudget == null
        ? `${p.status}${p.isOverhead ? " - overhead" : ""}`
        : `${p.status}${p.isOverhead ? " - overhead" : ""} - ${fmtCompactUsd(Math.max(p.remainingBudget, 0))} available`,
      95,
    ),
    emoji: { name: p.isOverhead ? "🌿" : p.status === "Updating" ? "🔄" : p.status === "Released" ? "🚀" : "🌳" },
  }));

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "hire",
        step: 2,
        totalSteps: 4,
        title: "🪶  Hire · Pick a project",
        prompt: `Pick which ${studio.name} project or overhead line this commitment funds.`,
        state: [
          { name: "Studio", value: `✓ ${studio.name}`, inline: true },
          { name: "Project", value: wizardNotChosen(), inline: true },
          { name: "Currency", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `hire:next_project:${studio.slug}`, placeholder: "Pick a project…", options })),
      wizardNavRow({ flow: "hire", back: { id: "hire:to_studio", label: "Back" } }),
    ],
  };
}

async function hireCommitmentStep(ctx: ViewCtx, projectId: string): Promise<DiscordPayload> {
  const proj = await getProjectById(projectId);
  if (!proj || !proj.studio) {
    return wizardErrorPayload(ctx, "hire", "Project not found", "That project no longer exists. Start over to pick another.");
  }
  const openRoleChoices = await getOpenHireRoles(projectId);
  if (openRoleChoices.length === 0) {
    return hireTypeStep(ctx, projectId, null);
  }

  const options: DiscordSelectOption[] = [
    ...openRoleChoices.slice(0, 24).map((role) => ({
      label: clipLabel(role.role, 90),
      value: buildHireCommitmentChoiceValue(role.id),
      description: clipLabel(`Open budget item · ${fmtCompactUsd(role.reservedUsd)} reserved`, 95),
      emoji: { name: "🌿" },
    })),
    {
      label: "Add new commitment",
      value: buildHireCommitmentChoiceValue(null),
      description: "This hire or budget item is not one of the open lines above",
      emoji: { name: "➕" },
    },
  ];

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "hire",
        step: 3,
        totalSteps: 5,
        title: "🪶  Hire · Match a budget item",
        prompt: "Open budget items are shown first. Pick one to update, or choose to add a new commitment.",
        state: [
          { name: "Studio", value: `✓ ${proj.studio.name}`, inline: true },
          { name: "Project", value: `✓ ${clip(proj.project.name, 36)}`, inline: true },
          { name: "Budget item", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `hire:next_commitment:${projectId}`, placeholder: "Pick an open budget item…", options })),
      wizardNavRow({
        flow: "hire",
        back: { id: `hire:to_project:${proj.studio.slug}`, label: "Back" },
      }),
    ],
  };
}

async function hireTypeStep(ctx: ViewCtx, projectId: string, openRoleId: string | null): Promise<DiscordPayload> {
  const proj = await getProjectById(projectId);
  if (!proj || !proj.studio) {
    return wizardErrorPayload(ctx, "hire", "Project not found", "That project no longer exists. Start over to pick another.");
  }
  const openRoleChoices = await getOpenHireRoles(projectId);
  const openRole = await getHireOpenRole(projectId, openRoleId);
  const options: DiscordSelectOption[] = [
    {
      label: "Person · Needs review",
      value: hireTypeSelectionValue("person_hire", "needs_review"),
      description: "Default path for a new hire or contractor line",
      emoji: { name: "👤" },
      default: true,
    },
    {
      label: "Person · Review done",
      value: hireTypeSelectionValue("person_hire", "review_done"),
      description: "Use when this commitment is already reviewed",
      emoji: { name: "✅" },
    },
    {
      label: "Budget item · Needs review",
      value: hireTypeSelectionValue("budget_item", "needs_review"),
      description: "For ads or other non-person budget lines",
      emoji: { name: "🧾" },
    },
    {
      label: "Budget item · Review done",
      value: hireTypeSelectionValue("budget_item", "review_done"),
      description: "Non-person line that is already reviewed",
      emoji: { name: "📌" },
    },
  ];

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "hire",
        step: 4,
        totalSteps: 5,
        title: "🪶  Hire · What kind of commitment is this?",
        prompt: "Separate the commitment type from its review state. Needs review is the default.",
        state: [
          { name: "Studio", value: `✓ ${proj.studio.name}`, inline: true },
          { name: "Project", value: `✓ ${clip(proj.project.name, 36)}`, inline: true },
          { name: "Budget item", value: openRole ? `✓ ${clip(openRole.role, 36)}` : "✓ New commitment", inline: true },
          { name: "Review", value: "Needs review (default)", inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `hire:next_type:${projectId}:${buildHireCommitmentChoiceValue(openRoleId)}`, placeholder: "Pick person or budget item…", options })),
      wizardNavRow({
        flow: "hire",
        back: { id: openRoleChoices.length > 0 ? `hire:to_commitment:${projectId}` : `hire:to_project:${proj.studio.slug}`, label: "Back" },
      }),
    ],
  };
}

async function hireCurrencyStep(
  ctx: ViewCtx,
  projectId: string,
  openRoleId: string | null,
  commitmentType: HireCommitmentType,
  reviewDefault: HireReviewDefault,
): Promise<DiscordPayload> {
  const proj = await getProjectById(projectId);
  if (!proj || !proj.studio) {
    return wizardErrorPayload(ctx, "hire", "Project not found", "That project no longer exists. Start over to pick another.");
  }
  const openRole = await getHireOpenRole(projectId, openRoleId);
  const robuxRate = await getRobuxToUsdRate();
  const studioName = proj.studio.name;
  const options: DiscordSelectOption[] = [
    {
      label: "USD",
      value: "USD",
      description: "Amount entered as US dollars",
      emoji: { name: "💵" },
    },
    {
      label: "Robux",
      value: "ROBUX",
      description: clipLabel(`Amount entered as Robux · rate $${robuxRate.toFixed(4)}/R$1`, 95),
      emoji: { name: "🟢" },
    },
  ];

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "hire",
        step: 5,
        totalSteps: 5,
        title: "🪶  Hire · Pick a currency",
        prompt: "Choose whether you'll enter the amount in USD or native Robux.",
        state: [
          { name: "Studio", value: `✓ ${studioName}`, inline: true },
          { name: "Project", value: `✓ ${clip(proj.project.name, 36)}`, inline: true },
          { name: "Type", value: commitmentType === "person_hire" ? "✓ Person" : "✓ Budget item", inline: true },
          { name: "Budget item", value: openRole ? `✓ ${clip(openRole.role, 36)}` : "✓ New commitment", inline: true },
          { name: "Review", value: hireReviewNeedsReview(reviewDefault) ? "✓ Needs review" : "✓ Review done", inline: true },
          { name: "Currency", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(
        stringSelect({
          id: `hire:next_currency:${projectId}:${buildHireCommitmentChoiceValue(openRoleId)}:${commitmentType === "person_hire" ? "p" : "b"}:${reviewDefault === "needs_review" ? "r" : "d"}`,
          placeholder: "Pick a currency…",
          options,
        }),
      ),
      wizardNavRow({
        flow: "hire",
        back: { id: `hire:to_type:${projectId}:${buildHireCommitmentChoiceValue(openRoleId)}`, label: "Back" },
      }),
    ],
  };
}

async function hireFinalModal(
  projectId: string,
  currency: HireCurrency,
  openRoleId: string | null,
  commitmentType: HireCommitmentType,
  reviewDefault: HireReviewDefault,
): Promise<DiscordModalPayload> {
  const isRobux = isRobuxCurrency(currency);
  const openRole = await getHireOpenRole(projectId, openRoleId);
  if (commitmentType === "budget_item") {
    return {
      custom_id: buildHireModalCustomId({ projectId, currency, openRoleId, commitmentType, reviewDefault }),
      title: isRobux ? "Hire · Robux budget item" : "Hire · USD budget item",
      components: [
        textInput({
          id: "budget_item",
          label: "Budget item",
          placeholder: "Ads, trailer, art outsourcing, etc.",
          value: openRole?.role,
          minLength: 1,
          maxLength: 120,
        }),
        textInput({
          id: "amount",
          label: isRobux ? "Amount (Robux)" : "Amount (USD)",
          placeholder: isRobux ? "25000" : "1250 or 1,250.00",
          minLength: 1,
          maxLength: 24,
        }),
        textInput({
          id: "due_date",
          label: "Due date",
          placeholder: "YYYY-MM-DD",
          required: true,
          maxLength: 10,
          minLength: 10,
        }),
        textInput({
          id: "notes",
          label: "Notes",
          style: TEXT_INPUT_PARAGRAPH,
          placeholder: "Optional agreement or scope details",
          required: false,
          maxLength: 500,
        }),
      ],
    };
  }

  return {
    custom_id: buildHireModalCustomId({ projectId, currency, openRoleId, commitmentType, reviewDefault }),
    title: isRobux ? "Hire · Robux commitment" : "Hire · USD commitment",
    components: [
      textInput({
        id: "person",
        label: "Person",
        placeholder: "Jath, Coffee, Forestly, etc.",
        minLength: 1,
        maxLength: 120,
      }),
      textInput({
        id: "position",
        label: "Position",
        placeholder: "Builder, Scripter, UI Designer, etc.",
        value: openRole?.role,
        minLength: 1,
        maxLength: 120,
      }),
      textInput({
        id: "amount",
        label: isRobux ? "Amount (Robux)" : "Amount (USD)",
        placeholder: isRobux ? "25000" : "1250 or 1,250.00",
        minLength: 1,
        maxLength: 24,
      }),
      textInput({
        id: "due_date",
        label: "Due date",
        placeholder: "YYYY-MM-DD",
        required: true,
        maxLength: 10,
        minLength: 10,
      }),
      textInput({
        id: "notes",
        label: "Notes",
        style: TEXT_INPUT_PARAGRAPH,
        placeholder: "Optional agreement or scope details",
        required: false,
        maxLength: 500,
      }),
    ],
  };
}

/* ---------- /pay wizard ---------- */

async function payStudioStep(ctx: ViewCtx): Promise<DiscordPayload> {
  const studios = await getStudioOverviews();
  if (studios.length === 0) {
    return wizardErrorPayload(ctx, "pay", "No studios", "There are no studios configured.");
  }
  const options: DiscordSelectOption[] = studios.slice(0, 25).map((s) => ({
    label: clipLabel(s.name, 90),
    value: s.slug,
    description: clipLabel(
      s.budgetPolicy === "hard_cap"
        ? `Hard cap ${fmtCompactUsd(s.cap)} · paid ${fmtCompactUsd(s.paid)}`
        : `Flexible · paid ${fmtCompactUsd(s.paid)}`,
      95,
    ),
    emoji: { name: s.slug === "gmg" ? "🔥" : s.budgetPolicy === "hard_cap" ? "🌳" : "🌿" },
  }));

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "pay",
        step: 1,
        totalSteps: 4,
        title: "💰  Pay · Pick a studio",
        prompt: "Choose the studio whose commitment you'll pay.",
        state: [
          { name: "Studio", value: wizardNotChosen(), inline: true },
          { name: "Project", value: wizardNotChosen(), inline: true },
          { name: "Commitment", value: wizardNotChosen(), inline: true },
          { name: "Method", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: "pay:next_studio", placeholder: "Pick a studio…", options })),
      wizardNavRow({ flow: "pay" }),
    ],
  };
}

async function payProjectStep(ctx: ViewCtx, studioSlug: string): Promise<DiscordPayload> {
  const [studios, projectsList] = await Promise.all([
    getStudioOverviews(studioSlug),
    getPayableProjectsForStudio(studioSlug),
  ]);
  const studio = studios[0];
  const orderedProjects = await sortWizardProjectsInAdminOrder(projectsList);
  if (!studio) {
    return wizardErrorPayload(ctx, "pay", "Studio not found", `No studio exists with slug \`${studioSlug}\`.`);
  }
  if (orderedProjects.length === 0) {
    return {
      embeds: [
        wizardEmbed({
          ctx,
          flow: "pay",
          step: 2,
          totalSteps: 4,
          title: "💰  Pay · Nothing payable",
          prompt: `${studio.name} has no approved unpaid commitments right now.`,
          state: [
            { name: "Studio", value: `✓ ${studio.name}`, inline: true },
            { name: "Project", value: "_None available_", inline: true },
            { name: "Commitment", value: wizardNotChosen(), inline: true },
            { name: "Method", value: wizardNotChosen(), inline: true },
          ],
          color: COLOR_GOLD,
        }),
      ],
      components: [wizardNavRow({ flow: "pay", back: { id: "pay:to_studio", label: "Back" } })],
    };
  }

  const options: DiscordSelectOption[] = orderedProjects.slice(0, 25).map((p) => ({
    label: clipLabel(p.isOverhead ? `${p.name} (Overhead)` : p.name, 90),
    value: p.id,
    description: clipLabel(
      `${p.status}${p.isOverhead ? " · overhead" : ""} · ${p.openCommitmentCount ?? 0} payable · ${fmtCompactUsd(p.remainingBudget ?? 0)} left`,
      95,
    ),
    emoji: { name: p.isOverhead ? "🌿" : "🌳" },
  }));

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "pay",
        step: 2,
        totalSteps: 4,
        title: "💰  Pay · Pick a project",
        prompt: `Pick the ${studio.name} project the payment is for.`,
        state: [
          { name: "Studio", value: `✓ ${studio.name}`, inline: true },
          { name: "Project", value: wizardNotChosen(), inline: true },
          { name: "Commitment", value: wizardNotChosen(), inline: true },
          { name: "Method", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `pay:next_project:${studio.slug}`, placeholder: "Pick a project…", options })),
      wizardNavRow({ flow: "pay", back: { id: "pay:to_studio", label: "Back" } }),
    ],
  };
}

async function payCommitmentStep(ctx: ViewCtx, projectId: string): Promise<DiscordPayload> {
  const [proj, openCommitments] = await Promise.all([
    getProjectById(projectId),
    getOpenCommitmentsForProject(projectId),
  ]);
  if (!proj || !proj.studio) {
    return wizardErrorPayload(ctx, "pay", "Project not found", "That project no longer exists. Start over to pick another.");
  }
  if (openCommitments.length === 0) {
    return {
      embeds: [
        wizardEmbed({
          ctx,
          flow: "pay",
          step: 3,
          totalSteps: 4,
          title: "💰  Pay · No open commitments",
          prompt: `${proj.project.name} has no open commitments to pay.`,
          state: [
            { name: "Studio", value: `✓ ${proj.studio.name}`, inline: true },
            { name: "Project", value: `✓ ${clip(proj.project.name, 36)}`, inline: true },
            { name: "Commitment", value: "_None available_", inline: true },
            { name: "Method", value: wizardNotChosen(), inline: true },
          ],
          color: COLOR_GOLD,
        }),
      ],
      components: [
        wizardNavRow({ flow: "pay", back: { id: `pay:to_project:${proj.studio.slug}`, label: "Back" } }),
      ],
    };
  }

  const options: DiscordSelectOption[] = openCommitments.slice(0, 25).map((c) => {
    const remaining = commitmentDisplayRemaining(c);
    const amount = commitmentDisplayAmount(c);
    const label = clipLabel(commitmentDisplayName(c.personLabel, 90), 90);
    const status = c.status === "PARTIAL" ? "partial" : c.status === "APPROVED" ? "approved" : c.status.toLowerCase();
    const description = clipLabel(
      `${remaining.text} left · ${amount} · ${status}`,
      95,
    );
    return {
      label,
      value: c.publicCode ?? c.id,
      description,
      emoji: { name: isRobuxCurrency(c.currency) ? "🟢" : "💵" },
    };
  });

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "pay",
        step: 3,
        totalSteps: 4,
        title: "💰  Pay · Pick a commitment",
        prompt: "Pick the commitment you'll record a payment against.",
        state: [
          { name: "Studio", value: `✓ ${proj.studio.name}`, inline: true },
          { name: "Project", value: `✓ ${clip(proj.project.name, 36)}`, inline: true },
          { name: "Commitment", value: wizardNotChosen(), inline: true },
          { name: "Method", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({
        id: `pay:next_commitment:${projectId}`,
        placeholder: "Pick a commitment…",
        options,
      })),
      wizardNavRow({ flow: "pay", back: { id: `pay:to_project:${proj.studio.slug}`, label: "Back" } }),
    ],
  };
}

async function payMethodStep(ctx: ViewCtx, commitmentCode: string): Promise<DiscordPayload> {
  const code = commitmentCode.toUpperCase();
  const commitment = await loadCommitmentByPublicCodeOrId(commitmentCode);
  if (!commitment) {
    return wizardErrorPayload(ctx, "pay", "Commitment not found", "That payment line could not be found.");
  }
  const proj = await getProjectById(commitment.projectId);
  if (!proj || !proj.studio) {
    return wizardErrorPayload(ctx, "pay", "Project missing", "That commitment's project no longer exists.");
  }
  const [accounts, openCommitments] = await Promise.all([
    getLedgerAccounts(),
    getOpenCommitmentsForProject(commitment.projectId),
  ]);
  const payableCommitment = openCommitments.find((c) => c.publicCode === code || c.id === commitment.id);
  if (!payableCommitment) {
    return wizardErrorPayload(ctx, "pay", "Commitment is not payable", "That line is already paid, cancelled, planned, or has no remaining balance.");
  }

  const currency = commitment.currency ?? "USD";
  const remainingDisplay = formatNativeMoney(payableCommitment.remainingNative, currency);

  const accountOptions: DiscordSelectOption[] = accounts.slice(0, 24).map((a) => ({
    label: clipLabel(a.accountName, 90),
    value: clipLabel(a.accountName, 90),
    description: clipLabel(`${a.accountType} · ${fmtCompactUsd(toNumber(a.usdEquivalent))} available`, 95),
    emoji: { name: "💳" },
  }));

  const options: DiscordSelectOption[] = [
    ...accountOptions,
    {
      label: "Other / manual entry",
      value: PAY_METHOD_MANUAL,
      description: "I'll type the method into the next form",
      emoji: { name: "📝" },
    },
  ];

  return {
    embeds: [
      wizardEmbed({
        ctx,
        flow: "pay",
        step: 4,
        totalSteps: 4,
        title: "💰  Pay · Pick a method",
        prompt: "Pick where the money is coming from.",
        state: [
          { name: "Studio", value: `✓ ${proj.studio.name}`, inline: true },
          { name: "Project", value: `✓ ${clip(proj.project.name, 36)}`, inline: true },
          { name: "Commitment", value: `✓ ${commitmentDisplayName(commitment.personLabel, 36)}`, inline: false },
          { name: "Currency", value: isRobuxCurrency(currency) ? "Robux" : "USD", inline: true },
          { name: "Remaining", value: remainingDisplay, inline: true },
          { name: "Method", value: wizardNotChosen(), inline: true },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `pay:next_method:${code}`, placeholder: "Pick a payment method…", options })),
      wizardNavRow({ flow: "pay", back: { id: `pay:to_commitment:${commitment.projectId}`, label: "Back" } }),
    ],
  };
}

function canConfirmCoffeePayout(_userId: string | null, interaction: RawInteraction): boolean {
  return !!_userId && isOwner(interaction);
}

export const __discordRouteTestHooks = {
  handleSlashCommand,
  canConfirmCoffeePayout,
  payMethodStep,
  budgetListView,
  buildHireCommitmentChoiceValue,
  parseHireCommitmentChoiceValue,
  hireTypeSelectionValue,
  parseHireTypeSelection,
  buildHireModalCustomId,
  parseHireModalCustomId,
  paymentInitiationInstructionsMessage,
  buildPaymentInitiationMessage,
  setCommitmentStatus,
  clearPendingPaymentsForCommitment,
  pendingPaymentsView,
  pendingPaymentsBoardPayload,
  aggregatePendingCommitmentRows,
  canMarkCommitmentPending,
  sanitizePayload,
};

function payFinalModal(commitmentCode: string, method: string, currency: string): DiscordModalPayload {
  const isRobux = isRobuxCurrency(currency);
  const isManual = method === PAY_METHOD_MANUAL;
  const fields: DiscordModalActionRow[] = [];
  if (isManual) {
    fields.push(
      textInput({
        id: "method",
        label: "Method / source",
        placeholder: "Coffee, PayPal, Wise, etc.",
        maxLength: 80,
      }),
    );
  }
  fields.push(
    textInput({
      id: "amount",
      label: isRobux ? "Amount paid (Robux)" : "Amount paid (USD)",
      placeholder: isRobux ? "25000" : "1250 or 1,250.00",
      minLength: 1,
      maxLength: 24,
    }),
    textInput({
      id: "reference",
      label: "Reference / receipt",
      placeholder: "Optional",
      required: false,
      maxLength: 120,
    }),
    textInput({
      id: "notes",
      label: "Notes",
      style: TEXT_INPUT_PARAGRAPH,
      placeholder: "Optional context",
      required: false,
      maxLength: 500,
    }),
  );
  return {
    custom_id: `${MODAL_PAY_PREFIX}${commitmentCode}:${method}`,
    title: isRobux ? "Pay · Robux" : "Pay · USD",
    components: fields,
  };
}

/* ---------- wizard router ---------- */

type WizardRouteResult =
  | { kind: "payload"; payload: DiscordPayload }
  | { kind: "modal"; modal: DiscordModalPayload };

async function routeWizardComponent(
  customId: string,
  interaction: DiscordInteraction,
  ctx: ViewCtx,
): Promise<WizardRouteResult> {
  const parts = customId.split(":");
  const ns = parts[0] ?? "";
  const action = parts[1] ?? "";
  const rest = parts.slice(2);

  if (ns === "hire") {
    if (action === "cancel") return { kind: "payload", payload: wizardCanceledPayload(ctx, "hire") };
    if (action === "restart") return { kind: "payload", payload: await hireStudioStep(ctx) };
    if (action === "to_studio") return { kind: "payload", payload: await hireStudioStep(ctx) };
    if (action === "to_project") {
      const slug = rest.join(":");
      return { kind: "payload", payload: await hireProjectStep(ctx, slug) };
    }
    if (action === "next_studio") {
      const slug = interactionFirstValue(interaction);
      if (!slug) return { kind: "payload", payload: await hireStudioStep(ctx) };
      return { kind: "payload", payload: await hireProjectStep(ctx, slug) };
    }
    if (action === "next_project") {
      const projectId = interactionFirstValue(interaction);
      if (!projectId) {
        const slug = rest.join(":");
        return { kind: "payload", payload: await hireProjectStep(ctx, slug) };
      }
      return { kind: "payload", payload: await hireCommitmentStep(ctx, projectId) };
    }
    if (action === "to_commitment") {
      const projectId = rest.join(":");
      return { kind: "payload", payload: await hireCommitmentStep(ctx, projectId) };
    }
    if (action === "next_commitment") {
      const projectId = rest.join(":");
      const openRoleId = parseHireCommitmentChoiceValue(interactionFirstValue(interaction));
      return { kind: "payload", payload: await hireTypeStep(ctx, projectId, openRoleId) };
    }
    if (action === "to_type") {
      const projectId = rest[0] ?? "";
      const openRoleId = parseHireCommitmentChoiceValue(rest[1] ?? "");
      return { kind: "payload", payload: await hireTypeStep(ctx, projectId, openRoleId) };
    }
    if (action === "next_type") {
      const projectId = rest[0] ?? "";
      const openRoleId = parseHireCommitmentChoiceValue(rest[1] ?? "");
      const selection = parseHireTypeSelection(interactionFirstValue(interaction));
      if (!selection) {
        return { kind: "payload", payload: await hireTypeStep(ctx, projectId, openRoleId) };
      }
      return {
        kind: "payload",
        payload: await hireCurrencyStep(ctx, projectId, openRoleId, selection.commitmentType, selection.reviewDefault),
      };
    }
    if (action === "next_currency") {
      const projectId = rest[0] ?? "";
      const openRoleId = parseHireCommitmentChoiceValue(rest[1] ?? "");
      const selection = parseHireTypeSelection(`${rest[2] ?? ""}:${rest[3] ?? ""}`);
      const value = interactionFirstValue(interaction);
      if (!isHireCurrency(value) || !selection) {
        if (!selection) {
          return { kind: "payload", payload: await hireTypeStep(ctx, projectId, openRoleId) };
        }
        return {
          kind: "payload",
          payload: await hireCurrencyStep(ctx, projectId, openRoleId, selection.commitmentType, selection.reviewDefault),
        };
      }
      return {
        kind: "modal",
        modal: await hireFinalModal(projectId, value, openRoleId, selection.commitmentType, selection.reviewDefault),
      };
    }
  }

  if (ns === "pay") {
    if (action === "cancel") return { kind: "payload", payload: wizardCanceledPayload(ctx, "pay") };
    if (action === "restart") return { kind: "payload", payload: await payStudioStep(ctx) };
    if (action === "to_studio") return { kind: "payload", payload: await payStudioStep(ctx) };
    if (action === "to_project") {
      const slug = rest.join(":");
      return { kind: "payload", payload: await payProjectStep(ctx, slug) };
    }
    if (action === "to_commitment") {
      const projectId = rest.join(":");
      return { kind: "payload", payload: await payCommitmentStep(ctx, projectId) };
    }
    if (action === "next_studio") {
      const slug = interactionFirstValue(interaction);
      if (!slug) return { kind: "payload", payload: await payStudioStep(ctx) };
      return { kind: "payload", payload: await payProjectStep(ctx, slug) };
    }
    if (action === "next_project") {
      const projectId = interactionFirstValue(interaction);
      if (!projectId) {
        const slug = rest.join(":");
        return { kind: "payload", payload: await payProjectStep(ctx, slug) };
      }
      return { kind: "payload", payload: await payCommitmentStep(ctx, projectId) };
    }
    if (action === "next_commitment") {
      const code = interactionFirstValue(interaction);
      if (!code) {
        const projectId = rest.join(":");
        return { kind: "payload", payload: await payCommitmentStep(ctx, projectId) };
      }
      return { kind: "payload", payload: await payMethodStep(ctx, code) };
    }
    if (action === "next_method") {
      const code = rest.join(":");
      const method = interactionFirstValue(interaction);
      if (!method) {
        return { kind: "payload", payload: await payMethodStep(ctx, code) };
      }
      const c = await loadCommitmentByPublicCodeOrId(code);
      const currency = c?.currency ?? "USD";
      return { kind: "modal", modal: payFinalModal(code.toUpperCase(), method, currency) };
    }
  }

  return {
    kind: "payload",
    payload: wizardErrorPayload(ctx, ns === "pay" ? "pay" : "hire", "Unknown wizard step", "That wizard step isn't recognized. Start over to continue."),
  };
}

/* ---------- nav rows ---------- */

function viewNavRow(active: string): DiscordActionRow {
  return row(
    button({ id: "v:panel", label: "Home", style: active === "panel" ? BTN_SUCCESS : BTN_SECONDARY, emoji: "🌲" }),
    button({ id: "v:projects:0", label: "View", style: active.startsWith("projects") || active.startsWith("project") ? BTN_SUCCESS : BTN_SECONDARY, emoji: "🔎" }),
    button({ id: "v:budget:0", label: "Budget", style: active.startsWith("budget") ? BTN_SUCCESS : BTN_SECONDARY, emoji: "📊" }),
    button({ id: "v:pending", label: "Pending", style: active === "pending" ? BTN_SUCCESS : BTN_SECONDARY, emoji: "⏳" }),
  );
}

function viewAuxRow(active: string): DiscordActionRow {
  return row(
    button({ id: "v:due:7", label: "Due 7d", style: active === "due:7" ? BTN_SUCCESS : BTN_SECONDARY, emoji: "⏰" }),
    button({ id: "v:review", label: "Reviews", style: active === "review" ? BTN_SUCCESS : BTN_SECONDARY, emoji: "🪶" }),
  );
}

/* ---------- view builders ---------- */

async function panelView(ctx: ViewCtx): Promise<DiscordPayload> {
  const [studios, due, due14, reviews, resources, accounts] = await Promise.all([
    getStudioOverviews(),
    getDueSoon(7),
    getDueSoon(14),
    getAgreementNeedsReview(),
    getResourceLines(),
    getLedgerAccounts(),
  ]);

  const availableTotal =
    resources.reduce((s, r) => s + toNumber(r.usdEquivalent), 0) +
    accounts.reduce((s, r) => s + toNumber(r.usdEquivalent), 0);
  const dueTotal = due.reduce((s, r) => s + r.amountRemaining, 0);
  const dueUrgent = due.filter((r) => {
    if (!r.dueDate) return false;
    const d = daysUntil(r.dueDate);
    return d <= 2;
  }).length;

  const openedBy = ctx.userId ? `<@${ctx.userId}>` : "Admin";

  const heroFields = [
    { name: "Opened By", value: openedBy, inline: true },
    { name: "Panel", value: "Budget tools", inline: true },
    { name: "Visibility", value: "Only you", inline: true },
    {
      name: "Available Money",
      value: heroNumber(fmtCompactUsd(availableTotal), `${resources.length + accounts.length} entries`, ANSI.BOLD_GREEN),
      inline: true,
    },
    {
      name: "Due in 7 days",
      value: heroNumber(
        fmtCompactUsd(dueTotal),
        `${due.length} payment${due.length === 1 ? "" : "s"}${dueUrgent > 0 ? ` · ${dueUrgent} soon` : ""}`,
        dueUrgent > 0 ? ANSI.BOLD_RED : dueTotal > 0 ? ANSI.BOLD_YELLOW : ANSI.BOLD_GREEN,
      ),
      inline: true,
    },
    {
      name: "Reviews",
      value: heroNumber(
        String(reviews.length),
        reviews.length === 0 ? "none waiting" : "needs a look",
        reviews.length === 0 ? ANSI.BOLD_GREEN : ANSI.BOLD_YELLOW,
      ),
      inline: true,
    },
  ];

  const embeds: DiscordEmbed[] = [
    makeEmbed(ctx, {
      ...author(ctx, "ForestlyGames · Budget Command", ASSET_GAMES_ICON),
      title: "🌲  Budget Panel",
      description: `Private budget controls · updated ${relTs(new Date())}`,
      color: COLOR_FOREST,
      fields: heroFields,
      ...thumbnail(ctx, ASSET_PANEL_THUMB),
    }),
  ];

  if (studios.length > 0) {
    embeds.push(
      makeEmbed(ctx, {
        title: "🏛️  Budget left by studio",
        color: COLOR_CANOPY,
        description: studiosPulseBlock(studios),
      }),
    );
  }

  embeds.push(
    makeEmbed(ctx, {
      title: "🪶  Next actions",
      color: COLOR_AZURE,
      fields: buildNextActionFields(due14, reviews),
    }),
  );

  return {
    embeds,
    components: [viewNavRow("panel"), viewAuxRow("panel")],
  };
}

function studiosPulseBlock(studios: StudioOverview[]): string {
  const rows = studios.map((s) => {
    const free = s.budgetPolicy === "hard_cap" ? s.unallocated : 0;
    const planned = s.budgetPolicy === "hard_cap" ? s.allocated : Math.max(s.allocated, s.paid);
    return {
      flag: s.slug === "gmg" ? paint(ANSI.RED, "●") : flag(s.budgetPolicy === "hard_cap" ? "good" : "info"),
      name: clip(s.name, 13),
      budget: s.budgetPolicy === "hard_cap" ? fmtCompactUsd(s.cap) : "flex",
      free: s.budgetPolicy === "hard_cap" ? fmtCompactUsd(free) : "flex",
      planned: fmtCompactUsd(planned),
      split: s.budgetPolicy === "hard_cap"
        ? allocationBar({ total: s.cap, paid: 0, budgeted: s.allocated, width: 10 })
        : paint(ANSI.WHITE, "flex"),
    };
  });

  const tableText = ansiTable(rows, [
    { key: "flag", header: " ", width: 1 },
    { key: "name", header: "Studio", width: 13 },
    { key: "budget", header: "Budget", width: 7, align: "right" },
    { key: "free", header: "Free", width: 7, align: "right" },
    { key: "planned", header: "Planned", width: 7, align: "right" },
    { key: "split", header: "Plan", width: 10 },
  ]);
  return ansiBlock(tableText);
}

function buildNextActionFields(
  due: DueObligation[],
  reviews: Awaited<ReturnType<typeof getAgreementNeedsReview>>,
): DiscordEmbed["fields"] {
  const fields: DiscordEmbed["fields"] = [];

  const nextDue = due[0];
  fields.push({
    name: "Pay Next",
    value: nextDue
      ? [
          `**${clip(nextDue.projectName, 30)}**`,
          `${commitmentDisplayName(nextDue.personLabel, 24)} · ${fmtCompactUsd(nextDue.amountRemaining)}`,
          nextDue.dueDate ? `${shortCalendar(nextDue.dueDate)} · ${relTs(nextDue.dueDate)}` : "no date",
        ].join("\n")
      : "_Nothing due._",
    inline: true,
  });

  const watchedProject = highestDueProject(due);
  fields.push({
    name: "Most Due",
    value: watchedProject
      ? [
          `**${clip(watchedProject.projectName, 30)}**`,
          `${fmtCompactUsd(watchedProject.totalDue)} due in 14 days`,
          `${watchedProject.itemCount} payment${watchedProject.itemCount === 1 ? "" : "s"} · next ${shortCalendar(watchedProject.nextDueDate)}`,
        ].join("\n")
      : "_No due payments._",
    inline: true,
  });

  const reviewItem = reviews[0];
  fields.push({
    name: "Review",
    value: reviewItem
      ? [
          `**${clip(reviewItem.projectName, 30)}**`,
          `${commitmentDisplayName(reviewItem.personLabel, 24)}`,
          "agreement needs review",
        ].join("\n")
      : "_Queue clear._",
    inline: true,
  });

  return fields;
}

function commitmentDisplayName(personLabel: string, length: number): string {
  return clip(parseCommitmentPersonSlot(personLabel).displayPrimary, length);
}

function highestDueProject(rows: DueObligation[]) {
  const byProject = new Map<
    string,
    { projectName: string; totalDue: number; itemCount: number; nextDueDate: string }
  >();
  for (const row of rows) {
    if (!row.dueDate) continue;
    const current = byProject.get(row.projectId);
    if (!current) {
      byProject.set(row.projectId, {
        projectName: row.projectName,
        totalDue: row.amountRemaining,
        itemCount: 1,
        nextDueDate: row.dueDate,
      });
      continue;
    }
    current.totalDue += row.amountRemaining;
    current.itemCount += 1;
    if (row.dueDate < current.nextDueDate) current.nextDueDate = row.dueDate;
  }
  return [...byProject.values()].sort((a, b) => b.totalDue - a.totalDue)[0] ?? null;
}

async function studiosView(ctx: ViewCtx): Promise<DiscordPayload> {
  const studios = await getStudioOverviews();
  if (studios.length === 0) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "🏛️  Studios",
          description: "No studios are configured yet.",
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [viewNavRow("studios")],
    };
  }

  const totalCap = studios.reduce((s, x) => s + (x.budgetPolicy === "hard_cap" ? x.cap : 0), 0);
  const totalPlanned = studios.reduce((s, x) => s + (x.budgetPolicy === "hard_cap" ? x.allocated : 0), 0);
  const totalUnalloc = studios.reduce((s, x) => s + (x.budgetPolicy === "hard_cap" ? x.unallocated : 0), 0);

  const hero = [
    { name: "Total Budget", value: heroNumber(fmtCompactUsd(totalCap), "fixed budgets", ANSI.BOLD_GREEN), inline: true },
    { name: "Free Budget", value: heroNumber(fmtCompactUsd(totalUnalloc), "not assigned yet", ANSI.BOLD_YELLOW), inline: true },
    { name: "Planned", value: heroNumber(fmtCompactUsd(totalPlanned), "assigned to games", ANSI.BOLD_CYAN), inline: true },
  ];

  return {
    embeds: [
      makeEmbed(ctx, {
        ...author(ctx, "ForestlyGames · Studios", ASSET_GAMES_ICON),
        title: "🏛️  Studios Overview",
        description: `Per-studio budgets and money left · ${relTs(new Date())}`,
        color: COLOR_FOREST,
        fields: hero,
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
      makeEmbed(ctx, {
        title: "Budget left by studio",
        color: COLOR_CANOPY,
        description: studiosPulseBlock(studios),
      }),
    ],
    components: [viewNavRow("studios"), studioButtonsRow(studios)],
  };
}

function studioButtonsRow(studios: StudioOverview[]): DiscordActionRow {
  const buttons = studios.slice(0, 5).map((s) =>
    button({
      id: `v:studio:${s.slug}`,
      label: s.name.length > 22 ? `${s.name.slice(0, 21)}…` : s.name,
      style: BTN_PRIMARY,
      emoji: s.slug === "gmg" ? "🔥" : s.budgetPolicy === "hard_cap" ? "🌳" : "🌿",
    }),
  );
  return row(...buttons);
}

async function studioView(slug: string, ctx: ViewCtx): Promise<DiscordPayload> {
  const [detail, gmg] = await Promise.all([
    getStudioDetail(slug),
    slug === "gmg" ? getGmgKpis() : Promise.resolve(null),
  ]);
  if (!detail) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Studio not found",
          description: `No studio with slug \`${slug}\` was found.`,
          color: COLOR_DANGER,
        }),
      ],
      components: [viewNavRow("studios")],
    };
  }
  const { overview: s } = detail;
  const isGmg = s.slug === "gmg";
  const paid = isGmg && gmg ? gmg.coffeePaidSoFar : s.paid;
  const studioColor = isGmg ? COLOR_PartnerStudio : s.budgetPolicy === "hard_cap" ? COLOR_FOREST : COLOR_AZURE;
  const accentColor = isGmg ? ANSI.BOLD_RED : s.budgetPolicy === "hard_cap" ? ANSI.BOLD_GREEN : ANSI.BOLD_CYAN;

  const heroFields: DiscordEmbed["fields"] = [
    { name: isGmg ? "Coffee Paid" : "Paid", value: heroNumber(fmtCompactUsd(paid), isGmg ? "from Coffee" : "paid so far", ANSI.BOLD_CYAN), inline: true },
    { name: "Planned", value: heroNumber(fmtCompactUsd(s.allocated), "assigned to games", accentColor), inline: true },
  ];
  if (s.budgetPolicy === "hard_cap") {
    heroFields.push({
      name: "Free Budget",
      value: heroNumber(
        fmtCompactUsd(s.unallocated),
        "not assigned yet",
        s.unallocated < 0 ? ANSI.BOLD_RED : ANSI.BOLD_YELLOW,
      ),
      inline: true,
    });
  } else {
    heroFields.push({
      name: "Reserved",
      value: heroNumber(fmtCompactUsd(s.detailedReserved), "open obligations", ANSI.BOLD_YELLOW),
      inline: true,
    });
  }

  const policyChip =
    s.budgetPolicy === "hard_cap"
      ? `Fixed budget · ${formatUsd(s.cap)} total`
      : "Flexible policy";

  const headerEmbed = makeEmbed(ctx, {
    ...author(ctx, s.name, isGmg ? ASSET_DEVS_ICON : ASSET_GAMES_ICON),
    title: `${isGmg ? "🔥" : "🌳"}  ${s.name}`,
    description: `${policyChip} · ${s.projectCount} project${s.projectCount === 1 ? "" : "s"} · ${relTs(new Date())}`,
    color: studioColor,
    fields: heroFields,
    ...thumbnail(ctx, isGmg ? ASSET_FOREST_MARK : ASSET_LOGO),
  });

  const embeds: DiscordEmbed[] = [headerEmbed];

  if (s.budgetPolicy === "hard_cap") {
    embeds.push(
      makeEmbed(ctx, {
        title: isGmg ? "Cap breakdown" : "Budget picture",
        color: COLOR_CANOPY,
        description: ansiBlock(
          isGmg && gmg
            ? gmgCapStackedBlock(gmg)
            : [
                `${paint(ANSI.GRAY, "Planned       ")}${coloredBar(s.allocated, s.cap, 16)}`,
                `${paint(ANSI.GRAY, isGmg ? "demo-fund paid    " : "Paid          ")}${coloredBar(paid, s.cap, 16)}`,
              ].join("\n"),
        ),
      }),
    );
  }

  if (isGmg && detail.projects.length > 0) {
    embeds.push(
      makeEmbed(ctx, {
        title: "Projects",
        color: COLOR_AZURE,
        description: projectsBlock(detail.projects, { hideBarPercent: true }),
      }),
    );
  } else if (detail.fundingSources.length > 0) {
    embeds.push(
      makeEmbed(ctx, {
        title: "Money sources",
        color: COLOR_AZURE,
        description: fundingSourcesBlock(detail.fundingSources),
      }),
    );
  }

  return {
    embeds,
    components: [
      viewNavRow("studios"),
      row(button({ id: `v:studio:${slug}:detail`, label: "Projects detail", style: BTN_PRIMARY, emoji: "🔍" })),
    ],
  };
}

function fundingSourcesBlock(sources: { name: string; paid: number; budgeted: number }[]): string {
  const rows = sources.slice(0, 6).map((f) => ({
    name: clip(f.name, 18),
    paid: fmtCompactUsd(f.paid),
    budget: fmtCompactUsd(f.budgeted),
  }));
  return ansiBlock(
    ansiTable(rows, [
      { key: "name", header: "Source", width: 18 },
      { key: "paid", header: "Paid", width: 7, align: "right" },
      { key: "budget", header: "Budget", width: 7, align: "right" },
    ]),
  );
}

async function studioDetailView(slug: string, ctx: ViewCtx): Promise<DiscordPayload> {
  const [detail, gmg] = await Promise.all([
    getStudioDetail(slug),
    slug === "gmg" ? getGmgKpis() : Promise.resolve(null),
  ]);
  if (!detail) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Studio not found",
          description: `No studio with slug \`${slug}\` was found.`,
          color: COLOR_DANGER,
        }),
      ],
      components: [viewNavRow("studios")],
    };
  }
  const { overview: s, projects } = detail;
  const isGmg = s.slug === "gmg";
  const paid = isGmg && gmg ? gmg.coffeePaidSoFar : s.paid;
  const detailColor = isGmg ? COLOR_PartnerStudio_DEEP : s.budgetPolicy === "hard_cap" ? COLOR_CANOPY : COLOR_AZURE;
  const accentColor = isGmg ? ANSI.BOLD_RED : s.budgetPolicy === "hard_cap" ? ANSI.BOLD_GREEN : ANSI.BOLD_CYAN;

  const heroFields: DiscordEmbed["fields"] = [
    { name: isGmg ? "Coffee Paid" : "Paid", value: heroNumber(fmtCompactUsd(paid), isGmg ? "from Coffee" : "paid so far", ANSI.BOLD_CYAN), inline: true },
    { name: "Planned", value: heroNumber(fmtCompactUsd(s.allocated), "assigned to games", accentColor), inline: true },
    s.budgetPolicy === "hard_cap"
      ? {
          name: "Free Budget",
          value: heroNumber(
            fmtCompactUsd(s.unallocated),
            "not assigned yet",
            s.unallocated < 0 ? ANSI.BOLD_RED : ANSI.BOLD_YELLOW,
          ),
          inline: true,
        }
      : {
          name: "Reserved",
          value: heroNumber(fmtCompactUsd(s.detailedReserved), "open obligations", ANSI.BOLD_YELLOW),
          inline: true,
        },
  ];

  const headerEmbed = makeEmbed(ctx, {
    ...author(ctx, `${s.name} · Projects`, isGmg ? ASSET_DEVS_ICON : ASSET_GAMES_ICON),
    title: `${isGmg ? "🔥" : "🔍"}  Projects in ${s.name}`,
    description: `${projects.length} project${projects.length === 1 ? "" : "s"} · sorted by budget left · ${relTs(new Date())}`,
    color: detailColor,
    fields: heroFields,
    ...thumbnail(ctx, isGmg ? ASSET_FOREST_MARK : ASSET_LOGO),
  });

  const embeds: DiscordEmbed[] = [headerEmbed];

  if (projects.length > 0) {
    embeds.push(
      makeEmbed(ctx, {
        title: "Breakdown",
        color: detailColor,
        description: projectsBlock(projects, { hideBarPercent: isGmg }),
      }),
    );
  }

  return {
    embeds,
    components: [
      viewNavRow("studios"),
      row(button({ id: `v:studio:${slug}`, label: "Back to summary", style: BTN_SECONDARY, emoji: "⬅️" })),
    ],
  };
}

function projectsBlock(
  projects: { name: string; status: string; budget: number; paid: number; detailed: number }[],
  opts?: { hideBarPercent?: boolean },
): string {
  const sorted = [...projects]
    .map((p) => ({ ...p, remaining: p.budget - p.paid - p.detailed }))
    .sort((a, b) => a.remaining - b.remaining);
  const top = sorted.slice(0, 12);
  const bar = opts?.hideBarPercent ? coloredBarNoPercent : coloredBar;
  const rows = top.map((p) => {
    const ratio = p.budget > 0 ? (p.paid + p.detailed) / p.budget : 0;
    const state: "good" | "warn" | "danger" =
      ratio > 1 ? "danger" : ratio >= 0.9 ? "warn" : "good";
    return {
      flag: flag(state),
      name: clip(p.name, 18),
      status: clip(p.status, 7),
      budget: fmtCompactUsd(p.budget),
      paid: fmtCompactUsd(p.paid),
      used: bar(p.paid + p.detailed, Math.max(p.budget, 1), 10),
    };
  });
  const tableStr = ansiTable(rows, [
    { key: "flag", header: " ", width: 1 },
    { key: "name", header: "Project", width: 18 },
    { key: "status", header: "Status", width: 7 },
    { key: "budget", header: "Budget", width: 7, align: "right" },
    { key: "paid", header: "Paid", width: 7, align: "right" },
    { key: "used", header: "Used", width: 18 },
  ]);
  const more = sorted.length > top.length ? `\n${paint(ANSI.GRAY, `…and ${sorted.length - top.length} more`)}` : "";
  return ansiBlock(`${tableStr}${more}`);
}

/** PartnerStudio-only: one stacked bar + legend (amounts, no %). Not a strict partition of cap — shows relative scale. */
function gmgCapStackedBlock(k: GmgKpis): string {
  const committedUsd = Math.max(0, k.cap - k.leftAfterDetailedCommitments);
  const segments = [
    { label: "demo-fund paid", value: k.coffeePaidSoFar, color: ANSI.BOLD_CYAN },
    { label: "Open commitments", value: committedUsd, color: ANSI.BOLD_YELLOW },
    { label: "Budgeted on games", value: k.budgetedGamesUsd, color: ANSI.BOLD_RED },
    { label: "Unallocated", value: k.unallocatedToGames, color: ANSI.BOLD_GREEN },
  ];
  return stackedBarWithLegend(segments, 28);
}

async function gmgView(ctx: ViewCtx): Promise<DiscordPayload> {
  const [k, detail] = await Promise.all([getGmgKpis(), getStudioDetail("gmg")]);
  if (!k) {
    return {
      embeds: [
        makeEmbed(ctx, {
          ...author(ctx, "Moonlit Studio", ASSET_DEVS_ICON),
          title: "🔥  PartnerStudio budget unavailable",
          description: "PartnerStudio does not have a fixed budget set yet. Set the policy and budget in `/admin` or run `npx tsx scripts/ensure-gmg.ts`.",
          color: COLOR_PartnerStudio,
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [viewNavRow("gmg"), viewAuxRow("gmg")],
    };
  }

  const headerFields: DiscordEmbed["fields"] = [
    {
      name: "Coffee spent",
      value: heroNumber(
        fmtCompactUsd(k.coffeePaidSoFar),
        k.coffeePaidSourceConfigured ? "via Coffee account" : "account not set",
        k.coffeePaidSourceConfigured ? ANSI.BOLD_CYAN : ANSI.GRAY,
      ),
      inline: true,
    },
    {
      name: "Budgeted on games",
      value: heroNumber(fmtCompactUsd(k.budgetedGamesUsd), "sheet totals", ANSI.BOLD_RED),
      inline: true,
    },
    {
      name: "Unallocated",
      value: heroNumber(
        fmtCompactUsd(k.unallocatedToGames),
        "not on a game yet",
        k.unallocatedToGames < 0 ? ANSI.BOLD_RED : ANSI.BOLD_YELLOW,
      ),
      inline: true,
    },
  ];

  const embeds: DiscordEmbed[] = [
    makeEmbed(ctx, {
      ...author(ctx, "Moonlit Studio", ASSET_DEVS_ICON),
      title: "🔥  PartnerStudio studio budget",
      description: `Fixed cap **${formatUsd(k.cap)}** · Coffee, game budgets, and what is still free · ${relTs(new Date())}`,
      color: COLOR_PartnerStudio,
      fields: headerFields,
      ...thumbnail(ctx, ASSET_FOREST_MARK),
    }),
    makeEmbed(ctx, {
      title: "Cap breakdown",
      color: COLOR_PartnerStudio_DEEP,
      description: ansiBlock(gmgCapStackedBlock(k)),
    }),
  ];

  if (detail && detail.projects.length > 0) {
    embeds.push(
      makeEmbed(ctx, {
        title: "Projects",
        color: COLOR_PartnerStudio_DEEP,
        description: projectsBlock(detail.projects, { hideBarPercent: true }),
      }),
    );
  }

  if (!k.coffeePaidSourceConfigured) {
    embeds.push(
      makeEmbed(ctx, {
        title: "Setup note",
        color: COLOR_PartnerStudio_DEEP,
        description:
          "Set the **Coffee** payout account in admin budget settings so “Coffee spent” matches real Coffee payouts.",
      }),
    );
  }

  return {
    embeds,
    components: [
      viewNavRow("gmg"),
      viewAuxRow("gmg"),
      row(button({ id: "v:studio:gmg", label: "PartnerStudio studio detail", style: BTN_PRIMARY, emoji: "🔥" })),
    ],
  };
}

async function dueView(days: number, ctx: ViewCtx): Promise<DiscordPayload> {
  const safeDays = Math.min(Math.max(Math.trunc(days), 1), 60);
  const rows = await getDueSoon(safeDays);
  const total = rows.reduce((sum, r) => sum + r.amountRemaining, 0);
  const active = `due:${safeDays}`;
  const urgent = rows.filter((r) => r.dueDate && daysUntil(r.dueDate) <= 2).length;
  const reviewCount = rows.filter((r) => r.agreementNeedsReview).length;

  if (rows.length === 0) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: `⏰  Due Soon · ${safeDays} Days`,
          description: "No open obligations in this window.",
          color: COLOR_FOREST,
          fields: [
            {
              name: "Status",
              value: heroNumber("0", "all clear", ANSI.BOLD_GREEN),
              inline: true,
            },
            {
              name: "Window",
              value: heroNumber(`${safeDays}d`, "days ahead", ANSI.BOLD_CYAN),
              inline: true,
            },
            {
              name: "Refreshed",
              value: heroNumber("now", "just synced", ANSI.BOLD_BLUE),
              inline: true,
            },
          ],
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [viewNavRow(active), viewAuxRow(active)],
    };
  }

  const headerFields: DiscordEmbed["fields"] = [
    {
      name: "Total Remaining",
      value: heroNumber(fmtCompactUsd(total), `over ${rows.length} item${rows.length === 1 ? "" : "s"}`, ANSI.BOLD_YELLOW),
      inline: true,
    },
    {
      name: "Urgent",
      value: heroNumber(
        String(urgent),
        urgent === 0 ? "in next 48h" : "≤ 2 days",
        urgent > 0 ? ANSI.BOLD_RED : ANSI.BOLD_GREEN,
      ),
      inline: true,
    },
    {
      name: "Need Review",
      value: heroNumber(
        String(reviewCount),
        reviewCount === 0 ? "agreements ok" : "agreements flagged",
        reviewCount > 0 ? ANSI.BOLD_YELLOW : ANSI.BOLD_GREEN,
      ),
      inline: true,
    },
  ];

  const grouped = groupByDate(rows);
  const groupEmbeds: DiscordEmbed[] = [];
  const today = new Date();
  let shownItems = 0;
  for (const [dateKey, items] of grouped) {
    if (shownItems >= 20) break;
    const dateValue = dateKey === "no-date" ? null : new Date(dateKey);
    const slice = items.slice(0, Math.max(0, 20 - shownItems));
    shownItems += slice.length;
    const headerLine =
      dateValue !== null
        ? `${shortCalendar(dateValue)} · ${relTs(dateValue)}`
        : "Undated";
    const d = dateValue !== null ? daysUntil(dateValue, today) : Number.POSITIVE_INFINITY;
    const state: "danger" | "warn" | "good" | "muted" =
      dateValue === null ? "muted" : d <= 2 ? "danger" : d <= 7 ? "warn" : "good";
    const tableRows = slice.map((r) => ({
      flag: flag(state),
      project: clip(r.projectName, 16),
      person: commitmentDisplayName(r.personLabel, 18),
      amount: fmtCompactUsd(r.amountRemaining),
    }));
    const block = ansiBlock(
      ansiTable(tableRows, [
        { key: "flag", header: " ", width: 1 },
        { key: "project", header: "Project", width: 16 },
        { key: "person", header: "Person", width: 18 },
        { key: "amount", header: "$", width: 7, align: "right" },
      ]),
    );
    groupEmbeds.push(
      makeEmbed(ctx, {
        title: headerLine,
        color: state === "danger" ? COLOR_DANGER : state === "warn" ? COLOR_GOLD : COLOR_CANOPY,
        description: block,
      }),
    );
  }

  const more = rows.length - shownItems;
  if (more > 0) {
    groupEmbeds.push(
      makeEmbed(ctx, {
        title: `…and ${more} more`,
        color: COLOR_AZURE,
        description: "Use the Due buttons to widen the window.",
      }),
    );
  }

  return {
    embeds: [
      makeEmbed(ctx, {
        title: `⏰  Due Soon · ${safeDays} Days`,
        description: `Sorted by due date · ${relTs(new Date())}`,
        color: urgent > 0 ? COLOR_DANGER : COLOR_GOLD,
        fields: headerFields,
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
      ...groupEmbeds.slice(0, 9),
    ],
    components: [viewNavRow(active), viewAuxRow(active)],
  };
}

function groupByDate(rows: DueObligation[]): Array<[string, DueObligation[]]> {
  const map = new Map<string, DueObligation[]>();
  for (const r of rows) {
    const key = r.dueDate ?? "no-date";
    const arr = map.get(key) ?? [];
    arr.push(r);
    map.set(key, arr);
  }
  return [...map.entries()].sort(([a], [b]) => {
    if (a === "no-date") return 1;
    if (b === "no-date") return -1;
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

async function pressureView(ctx: ViewCtx): Promise<DiscordPayload> {
  const all = await getProjectBudgetPressure();
  if (all.length === 0) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "🔥  Project Budget Risk",
          description: "No projects found.",
          color: COLOR_FOREST,
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [viewNavRow("pressure"), viewAuxRow("pressure")],
    };
  }

  const actionable = all.filter((r) => r.remaining < 0 || !isReleasedStatus(r.status));
  const sorted = [...actionable].sort((a, b) => a.remaining - b.remaining);
  const over = all.filter((r) => r.remaining < 0).sort((a, b) => a.remaining - b.remaining);
  const tight = actionable.filter((r) => r.remaining >= 0 && r.budget > 0 && r.remaining / r.budget < 0.15);
  const top = sorted.slice(0, 10);
  const topPressure = over[0] ?? tight[0] ?? sorted[0];

  const headerFields: DiscordEmbed["fields"] = [
    {
      name: "Needs Attention",
      value: heroNumber(
        clip(topPressure?.name ?? "—", 14),
        topPressure
          ? `${topPressure.remaining < 0 ? "over " : "left "}${fmtCompactUsd(Math.abs(topPressure.remaining))}`
          : "n/a",
        topPressure?.remaining && topPressure.remaining < 0 ? ANSI.BOLD_RED : ANSI.BOLD_YELLOW,
      ),
      inline: true,
    },
    {
      name: "Over Budget",
      value: heroNumber(
        String(over.length),
        over.length === 0 ? "all under" : "project" + (over.length === 1 ? "" : "s"),
        over.length > 0 ? ANSI.BOLD_RED : ANSI.BOLD_GREEN,
      ),
      inline: true,
    },
    {
      name: "Almost Full",
      value: heroNumber(
        String(tight.length),
        tight.length === 0 ? "headroom ok" : "≤15% left",
        tight.length > 0 ? ANSI.BOLD_YELLOW : ANSI.BOLD_GREEN,
      ),
      inline: true,
    },
  ];

  const tableRows = top.map((p) => ({
    flag: flag(p.remaining < 0 ? "danger" : p.budget > 0 && p.remaining / p.budget < 0.15 ? "warn" : "good"),
    name: clip(p.name, 16),
    studio: clip(p.studioSlug, 6),
    budget: fmtCompactUsd(p.budget),
    used: coloredBar(p.paid + p.detailedUsedReserved, Math.max(p.budget, 1), 10),
  }));

  const tableBlock = ansiBlock(
    ansiTable(tableRows, [
      { key: "flag", header: " ", width: 1 },
      { key: "name", header: "Project", width: 16 },
      { key: "studio", header: "Studio", width: 6 },
      { key: "budget", header: "Budget", width: 7, align: "right" },
      { key: "used", header: "Used", width: 18 },
    ]),
  );

  return {
    embeds: [
      makeEmbed(ctx, {
        title: "🔥  Project Budget Risk",
        description: `Active games sorted by remaining budget · ${relTs(new Date())}`,
        color: over.length > 0 ? COLOR_DANGER : tight.length > 0 ? COLOR_GOLD : COLOR_CANOPY,
        fields: headerFields,
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
      makeEmbed(ctx, {
        title: "Closest to budget",
        color: over.length > 0 ? COLOR_DANGER : COLOR_GOLD,
        description: top.length > 0 ? tableBlock : "No active budget risk right now.",
      }),
    ],
    components: [viewNavRow("pressure"), viewAuxRow("pressure")],
  };
}

function isReleasedStatus(status: string): boolean {
  return status.trim().toLowerCase() === "released";
}

type AgreementReviewRow = Awaited<ReturnType<typeof getAgreementNeedsReview>>[number];

function reviewProjectName(row: AgreementReviewRow): string {
  return row.projectIsOverhead ? `${row.projectName} (Overhead)` : row.projectName;
}

function reviewSelectOptions(rows: AgreementReviewRow[]): DiscordSelectOption[] {
  return rows.slice(0, 25).map((row) => ({
    label: clipLabel(commitmentDisplayName(row.personLabel, 90), 90),
    value: row.id,
    description: clipLabel(reviewProjectName(row), 95),
  }));
}

async function reviewView(ctx: ViewCtx): Promise<DiscordPayload> {
  const rows = await getAgreementNeedsReview();
  if (rows.length === 0) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Agreement Review Queue",
          description: `Nothing to review - ${relTs(new Date())}`,
          color: COLOR_CANOPY,
          fields: [
            { name: "Status", value: "All clear", inline: true },
            { name: "Pending", value: "0", inline: true },
            { name: "Refreshed", value: relTs(new Date()), inline: true },
          ],
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [viewNavRow("review"), viewAuxRow("review")],
    };
  }

  const byProject = new Map<string, AgreementReviewRow[]>();
  for (const r of rows) {
    const projectName = reviewProjectName(r);
    const list = byProject.get(projectName) ?? [];
    list.push(r);
    byProject.set(projectName, list);
  }
  const projectCount = byProject.size;

  const visibleRows = rows.slice(0, 12);
  const queueBlock = visibleRows
    .map((r) => [
      `**${commitmentDisplayName(r.personLabel, 90)}**`,
      reviewProjectName(r),
    ].join("\n"))
    .join("\n\n");
  const more = rows.length - visibleRows.length;

  return {
    embeds: [
      makeEmbed(ctx, {
        title: "Agreement Review Queue",
        description: `Commitments flagged for agreement review - ${relTs(new Date())}`,
        color: COLOR_GOLD,
        fields: [
          { name: "Pending", value: heroNumber(String(rows.length), `commitment${rows.length === 1 ? "" : "s"}`, ANSI.BOLD_YELLOW), inline: true },
          { name: "Projects", value: heroNumber(String(projectCount), "affected", ANSI.BOLD_CYAN), inline: true },
          { name: "Status", value: heroNumber("Open", "awaiting review", ANSI.BOLD_YELLOW), inline: true },
        ],
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
      makeEmbed(ctx, {
        title: "Queue",
        color: COLOR_GOLD,
        description: more > 0 ? `${queueBlock}\n\n...and ${more} more` : queueBlock,
      }),
    ],
    components: [
      selectRow(stringSelect({ id: "review:select", placeholder: "Open a commitment to review...", options: reviewSelectOptions(rows) })),
      viewNavRow("review"),
      viewAuxRow("review"),
    ],
  };
}
async function resourcesView(ctx: ViewCtx): Promise<DiscordPayload> {
  const [resourceRows, accountRows, accountUsage] = await Promise.all([
    getResourceLines(),
    getLedgerAccounts(),
    getLedgerAccountUtilization(),
  ]);
  const resourceTotal = resourceRows.reduce((sum, r) => sum + toNumber(r.usdEquivalent), 0);
  const accountTotal = accountRows.reduce((sum, r) => sum + toNumber(r.usdEquivalent), 0);
  const combined = resourceTotal + accountTotal;

  const headerFields: DiscordEmbed["fields"] = [
    {
      name: "Other Money",
      value: heroNumber(
        fmtCompactUsd(resourceTotal),
        `${resourceRows.length} line${resourceRows.length === 1 ? "" : "s"}`,
        ANSI.BOLD_GREEN,
      ),
      inline: true,
    },
    {
      name: "Accounts",
      value: heroNumber(
        fmtCompactUsd(accountTotal),
        `${accountRows.length} account${accountRows.length === 1 ? "" : "s"}` ,
        ANSI.BOLD_CYAN,
      ),
      inline: true,
    },
    {
      name: "Total",
      value: heroNumber(fmtCompactUsd(combined), "available money", ANSI.BOLD_YELLOW),
      inline: true,
    },
  ];

  const embeds: DiscordEmbed[] = [
    makeEmbed(ctx, {
      title: "Money & accounts",
      description: `Available money and payment accounts · ${relTs(new Date())}` ,
      color: COLOR_FOREST,
      fields: headerFields,
      ...thumbnail(ctx, ASSET_FOREST_MARK),
    }),
  ];

  if (resourceRows.length > 0) {
    const visibleResources = resourceRows.slice(0, 8);
    const resourceBlock = visibleResources
      .map((r) => {
        const label = clip(r.ownerLabel ? `${r.resourceType} - ${r.ownerLabel}` : r.resourceType, 48);
        return `**${label}**\n${fmtCompactUsd(toNumber(r.usdEquivalent))}`;
      })
      .join("\n\n");
    const hiddenResources = resourceRows.length - visibleResources.length;
    embeds.push(
      makeEmbed(ctx, {
        title: "Other Money",
        color: COLOR_CANOPY,
        description: hiddenResources > 0 ? `${resourceBlock}\n\n...and ${hiddenResources} more` : resourceBlock,
      }),
    );
  }

  if (accountRows.length > 0) {
    const visibleAccounts = accountRows.slice(0, 8);
    const accountBlock = visibleAccounts
      .map((r) => {
        const total = toNumber(r.usdEquivalent);
        const usage = accountUsage[r.accountName];
        const paid = usage?.paid ?? 0;
        const budgeted = usage?.budgeted ?? 0;
        const free = accountFreeUsd(total, usage);
        return [
          `**${clip(r.accountName, 48)}**`,
          `Total ${fmtCompactUsd(total)} · Paid ${fmtCompactUsd(paid)} · Planned ${fmtCompactUsd(budgeted)} · Free ${fmtCompactUsd(free)}`,
          ansiBlock(
            allocationBar({
              total,
              paid,
              budgeted,
              width: 18,
            }),
          ),
        ].join("\n");
      })
      .join("\n\n");
    const hiddenAccounts = accountRows.length - visibleAccounts.length;
    embeds.push(
      makeEmbed(ctx, {
        title: "Accounts",
        color: COLOR_AZURE,
        description: [
          "Paid = green | Planned = yellow | Free = light | Over = red",
          accountBlock,
          hiddenAccounts > 0 ? `...and ${hiddenAccounts} more` : "",
        ]
          .filter(Boolean)
          .join("\n\n"),
      }),
    );
  }

  return {
    embeds,
    components: [viewNavRow("resources"), viewAuxRow("resources")],
  };
}

function accountFreeUsd(total: number, usage: { paid: number; budgeted: number } | undefined): number {
  if (!usage) return total;
  return Math.max(total - Math.max(usage.budgeted, usage.paid), 0);
}

function allocationBar(opts: { total: number; paid: number; budgeted: number; width: number }): string {
  const cap = Math.max(opts.total, opts.paid, opts.budgeted, 1);
  const paid = Math.min(Math.max(opts.paid, 0), cap);
  const budgetedAfterPaid = Math.max(opts.budgeted - opts.paid, 0);
  const budgetedOnly = Math.min(budgetedAfterPaid, Math.max(opts.total - paid, 0));
  const free = Math.max(opts.total - paid - budgetedOnly, 0);
  const over = Math.max(opts.budgeted - opts.total, opts.paid - opts.total, 0);
  const [paidW, budgetedW, freeW, overW] = segmentWidths([paid, budgetedOnly, free, over], opts.width);
  return [
    paint(ANSI.GREEN, "=".repeat(paidW)),
    paint(ANSI.YELLOW, "=".repeat(budgetedW)),
    paint(ANSI.GRAY, "-".repeat(freeW)),
    paint(ANSI.RED, "!".repeat(overW)),
  ].join("");
}

function segmentWidths(values: number[], width: number): number[] {
  const total = values.reduce((sum, value) => sum + Math.max(value, 0), 0);
  if (total <= 0) return [0, 0, width, 0];
  const raw = values.map((value) => (Math.max(value, 0) / total) * width);
  const base = raw.map(Math.floor);
  let remaining = width - base.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const item of order) {
    if (remaining <= 0) break;
    base[item.index] += 1;
    remaining -= 1;
  }
  return base;
}

function projectSelectOptions(projectsList: DiscordBudgetProject[]): DiscordSelectOption[] {
  return projectsList.map((project) => ({
    label: clipLabel(formatDiscordProjectLabel(project), 80),
    value: project.id,
    description: clipLabel(
      `${project.status}${project.isOverhead ? " - overhead" : ""} - ${project.studioName} - left ${fmtCompactUsd(project.remaining)}`,
      95,
    ),
  }));
}

function projectPageButtons(kind: "projects" | "budget", page: number, hasPrev: boolean, hasNext: boolean): DiscordActionRow {
  return row(
    button({ id: `v:${kind}:${page - 1}`, label: "Previous", style: BTN_SECONDARY, disabled: !hasPrev }),
    button({ id: `v:${kind}:${page + 1}`, label: "Next", style: BTN_SECONDARY, disabled: !hasNext }),
  );
}

async function projectsPickerView(page: number, ctx: ViewCtx): Promise<DiscordPayload> {
  const sorted = sortDiscordProjects(await getDiscordBudgetProjects());
  const paged = paginateDiscordProjects(sorted, page, 25);

  if (paged.totalItems === 0) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Project view",
          description: "No projects or overhead lines are available.",
          color: COLOR_GOLD,
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [viewNavRow("projects")],
    };
  }

  return {
    embeds: [
      makeEmbed(ctx, {
        title: "Project view",
        description: `Pick a project to open its budget panel. Page ${paged.page + 1} of ${paged.totalPages}.`,
        color: COLOR_FOREST,
        fields: [
          { name: "Projects", value: String(paged.totalItems), inline: true },
          { name: "Order", value: "Admin Games order", inline: true },
          { name: "Updated", value: relTs(new Date()), inline: true },
        ],
        ...thumbnail(ctx, ASSET_PANEL_THUMB),
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `project:select:${paged.page}`, placeholder: "Pick a project...", options: projectSelectOptions(paged.items) })),
      projectPageButtons("projects", paged.page, paged.hasPrev, paged.hasNext),
      viewNavRow("projects"),
    ],
  };
}

async function budgetListView(page: number, ctx: ViewCtx): Promise<DiscordPayload> {
  const sorted = sortDiscordProjects(await getDiscordBudgetProjects());
  const paged = paginateDiscordProjects(sorted, page, 8);
  const totalBudget = sorted.reduce((sum, project) => sum + project.budget, 0);
  const totalPaid = sorted.reduce((sum, project) => sum + project.paid, 0);
  const totalOpen = sorted.reduce((sum, project) => sum + project.openCommitments, 0);
  const totalPending = sorted.reduce((sum, project) => sum + project.pendingPayments, 0);

  const projectBlocks = paged.items.map((project) => {
    const tone = project.status === "Cancelled"
      ? "[OFF]"
      : project.remaining < 0
        ? "[OVER]"
        : project.pendingPayments > 0
          ? "[PEND]"
          : "[OK]";
    const details = [
      `Status ${project.status}`,
      `Budget ${fmtCompactUsd(project.budget)}`,
      `Left ${fmtCompactUsd(project.remaining)}`,
    ];
    if (project.pendingPayments > 0) details.push(`Pending ${fmtCompactUsd(project.pendingPayments)}`);
    return [
      `${tone} **${clip(formatDiscordProjectLabel(project), 48)}**`,
      details.join(" · "),
    ].join("\n");
  });

  return {
    embeds: [
      makeEmbed(ctx, {
        title: "Project budgets",
        description: `Admin Games order - page ${paged.page + 1} of ${paged.totalPages} - ${relTs(new Date())}`,
        color: COLOR_FOREST,
        fields: [
          { name: "Budgeted", value: heroNumber(fmtCompactUsd(totalBudget), `${sorted.length} projects`, ANSI.BOLD_CYAN), inline: true },
          { name: "Paid", value: heroNumber(fmtCompactUsd(totalPaid), "recorded", ANSI.BOLD_GREEN), inline: true },
          { name: "Open", value: heroNumber(fmtCompactUsd(totalOpen), "still owed", ANSI.BOLD_YELLOW), inline: true },
          { name: "Pending", value: heroNumber(fmtCompactUsd(totalPending), "requested", totalPending > 0 ? ANSI.BOLD_YELLOW : ANSI.BOLD_GREEN), inline: true },
        ],
        ...thumbnail(ctx, ASSET_PANEL_THUMB),
      }),
      makeEmbed(ctx, {
        title: "Projects",
        color: COLOR_CANOPY,
        description: projectBlocks.length > 0 ? projectBlocks.join("\n\n") : "No projects found.",
        fields: [
          { name: "Key", value: "[OK] on track · [PEND] pending payment · [OVER] over budget · [OFF] cancelled", inline: false },
        ],
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `project:select:${paged.page}`, placeholder: "Open one of these projects...", options: projectSelectOptions(paged.items) })),
      projectPageButtons("budget", paged.page, paged.hasPrev, paged.hasNext),
      viewNavRow("budget"),
      viewAuxRow("budget"),
    ],
  };
}

function commitmentRowsBlock(rows: DiscordProjectCommitmentRow[]): string {
  if (rows.length === 0) return "No commitments on this project yet.";
  const items = rows.slice(0, 8).map((commitment) =>
    formatCommitmentListItem({
      id: commitment.id,
      publicCode: commitment.publicCode,
      projectName: "",
      personLabel: commitmentDisplayName(commitment.personLabel, 80),
      amount: commitment.amount,
      currency: commitment.currency,
      paid: commitment.paid,
      pending: commitment.pending,
      remaining: commitment.remaining,
      status: commitment.status,
      agreementNeedsReview: commitment.agreementNeedsReview,
      dueDate: commitment.dueDate,
    }).replace("\n · ", "\n"),
  );
  const more = rows.length > items.length ? `\n\n...and ${rows.length - items.length} more` : "";
  return `${items.join("\n\n")}${more}`;
}

async function projectPanelView(projectId: string, ctx: ViewCtx): Promise<DiscordPayload> {
  const panel = await getDiscordProjectPanel(projectId);
  if (!panel) {
    return errorPayload(ctx, "Project not found", "That project could not be found. Open `/view` and choose another project.", COLOR_GOLD);
  }

  const { project, commitments: projectCommitments } = panel;
  const pendingCount = projectCommitments.filter((commitment) => commitment.pending > 0).length;
  const deadline = project.targetDeadline ? `${shortCalendar(project.targetDeadline)}\n${relTs(project.targetDeadline)}` : "_Not set_";

  return {
    embeds: [
      makeEmbed(ctx, {
        title: clip(formatDiscordProjectLabel(project), 80),
        description: `${project.studioName} - ${project.status}${project.isOverhead ? " - overhead" : ""} - ${relTs(new Date())}`,
        color: project.remaining < 0 ? COLOR_DANGER : COLOR_FOREST,
        fields: [
          { name: "Budget", value: heroNumber(fmtCompactUsd(project.budget), "top line", ANSI.BOLD_CYAN), inline: true },
          { name: "Paid", value: heroNumber(fmtCompactUsd(project.paid), "recorded", ANSI.BOLD_GREEN), inline: true },
          { name: "Still owed", value: heroNumber(fmtCompactUsd(project.openCommitments), "open commitments", ANSI.BOLD_YELLOW), inline: true },
          { name: "Pending", value: heroNumber(fmtCompactUsd(project.pendingPayments), `${pendingCount} line${pendingCount === 1 ? "" : "s"}`, project.pendingPayments > 0 ? ANSI.BOLD_YELLOW : ANSI.BOLD_GREEN), inline: true },
          { name: "Budget left", value: heroNumber(fmtCompactUsd(project.remaining), project.remaining < 0 ? "over budget" : "available", project.remaining < 0 ? ANSI.BOLD_RED : ANSI.BOLD_GREEN), inline: true },
          { name: "Deadline", value: deadline, inline: true },
        ],
        ...thumbnail(ctx, ASSET_LOGO),
      }),
      makeEmbed(ctx, {
        title: "Commitments",
        color: COLOR_CANOPY,
        description: commitmentRowsBlock(projectCommitments),
        fields: projectCommitments.length > 0
          ? [
              {
                name: "Needs review",
                value: String(projectCommitments.filter((row) => row.agreementNeedsReview).length),
                inline: true,
              },
              {
                name: "Budget items",
                value: String(projectCommitments.filter((row) => describeDiscordCommitmentIdentity(row.personLabel).type === "budget_item").length),
                inline: true,
              },
              {
                name: "Filled open items",
                value: String(projectCommitments.filter((row) => !!row.filledOpenRoleName).length),
                inline: true,
              },
            ]
          : undefined,
      }),
    ],
    components: [
      row(
        button({ id: `project:add:${project.id}`, label: "Add commitment", style: BTN_PRIMARY }),
        button({ id: `project:edit_pick:${project.id}`, label: "Edit commitment", style: BTN_SECONDARY, disabled: projectCommitments.length === 0 }),
        button({ id: `pay:to_commitment:${project.id}`, label: "Pay", style: BTN_SECONDARY }),
        button({ id: "v:projects:0", label: "Back", style: BTN_SECONDARY }),
      ),
      viewNavRow("project"),
    ],
  };
}

async function projectCommitmentPickerView(projectId: string, ctx: ViewCtx): Promise<DiscordPayload> {
  const panel = await getDiscordProjectPanel(projectId);
  if (!panel) return errorPayload(ctx, "Project not found", "That project could not be found.", COLOR_GOLD);
  if (panel.commitments.length === 0) {
    return errorPayload(ctx, "No commitments", "This project does not have any commitments to edit yet.", COLOR_GOLD);
  }

  const options = panel.commitments.slice(0, 25).map((commitment) => ({
    label: clipLabel(commitmentDisplayName(commitment.personLabel, 70), 80),
    value: commitment.id,
    description: clipLabel(`${commitment.status} - ${formatNativeMoney(commitment.amount, commitment.currency)} - paid ${formatNativeMoney(commitment.paid, commitment.currency)}`, 95),
  }));

  return {
    embeds: [
      makeEmbed(ctx, {
        title: `Edit commitment · ${clip(panel.project.name, 60)}`,
        description: "Pick the commitment you want to edit.",
        color: COLOR_FOREST,
      }),
    ],
    components: [
      selectRow(stringSelect({ id: `project:edit_select:${projectId}`, placeholder: "Pick a commitment...", options })),
      row(button({ id: `v:project:${projectId}`, label: "Back to project", style: BTN_SECONDARY })),
    ],
  };
}

function projectAddModal(projectId: string): DiscordModalPayload {
  return {
    custom_id: `${MODAL_PROJECT_ADD_PREFIX}${projectId}`,
    title: "Add commitment",
    components: [
      textInput({ id: "person", label: "Person / slot", placeholder: "Coffee - Builder" }),
      textInput({ id: "amount", label: "Amount USD", placeholder: "1250" }),
      textInput({ id: "due_date", label: "Due date", placeholder: "YYYY-MM-DD or blank", required: false }),
      textInput({ id: "notes", label: "Notes", style: TEXT_INPUT_PARAGRAPH, required: false, maxLength: 500 }),
    ],
  };
}

async function projectEditModal(commitmentId: string, source?: "review"): Promise<DiscordModalPayload | null> {
  const db = getDb();
  const [commitment] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!commitment) return null;
  return {
    custom_id: `${MODAL_PROJECT_EDIT_PREFIX}${commitment.id}${source ? `:${source}` : ""}`,
    title: "Edit commitment",
    components: [
      textInput({ id: "person", label: "Person / slot", value: commitment.personLabel }),
      textInput({ id: "amount", label: `Amount (${commitment.currency})`, value: toNumber(commitment.amount).toFixed(2) }),
      textInput({ id: "due_date", label: "Due date", value: commitment.dueDate ?? "", placeholder: "YYYY-MM-DD or blank", required: false }),
      textInput({ id: "status", label: "Status", value: commitment.status, placeholder: "APPROVED, PLANNED, or CANCELLED" }),
      textInput({ id: "notes", label: "Notes", style: TEXT_INPUT_PARAGRAPH, value: commitment.notes ?? "", required: false, maxLength: 500 }),
    ],
  };
}

async function pendingPaymentsView(ctx: ViewCtx): Promise<DiscordPayload> {
  const rows = await getPendingPaymentsForDiscord();
  const pendingRows = aggregatePendingCommitmentRows(rows);
  const pendingCount = pendingRows.length;
  const rate = await getRobuxToUsdRate();
  const pendingTotal = pendingRows.reduce((sum, row) => sum + amountToUsd(row.amount, row.currency, rate), 0);

  if (pendingCount === 0) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Pending payments",
          description: `No pending payments right now · ${relTs(new Date())}`,
          color: COLOR_CANOPY,
          fields: [
            { name: "Pending", value: "0", inline: true },
            { name: "Total", value: formatUsd(0), inline: true },
          ],
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [
        row(
          button({ id: "pending:mark_pick", label: "Mark another pending", style: BTN_PRIMARY }),
          button({ id: "pending:resync", label: "Resync", style: BTN_SECONDARY, emoji: "🔄" }),
        ),
        viewNavRow("pending"),
        viewAuxRow("pending"),
      ],
    };
  }

  const visibleRows = pendingRows.slice(0, 10);
  const queue = visibleRows
    .map((payment) => {
      const method = payment.method ? ` via ${payment.method}` : "";
      return [
        `**Pending** - **${formatNativeMoney(payment.amount, payment.currency)}**${method}`,
        commitmentDisplayName(payment.personLabel, 80),
        clip(payment.projectName, 90),
      ].join("\n");
    })
    .join("\n\n");
  const more = pendingRows.length > visibleRows.length ? `\n\n...and ${pendingRows.length - visibleRows.length} more` : "";

  return {
    embeds: [
      makeEmbed(ctx, {
        title: "Pending payments",
        description: `Requested payments still waiting to clear · ${relTs(new Date())}`,
        color: COLOR_GOLD,
        fields: [
          { name: "Pending", value: heroNumber(String(pendingCount), "payment requests", ANSI.BOLD_YELLOW), inline: true },
          { name: "Total", value: heroNumber(fmtCompactUsd(pendingTotal), "awaiting payment", ANSI.BOLD_YELLOW), inline: true },
        ],
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
      makeEmbed(ctx, {
        title: "Queue",
        color: COLOR_GOLD,
        description: `${queue}${more}`,
      }),
    ],
    components: [
      selectRow(stringSelect({
        id: "commitment:select",
        placeholder: "Open a pending commitment...",
        options: pendingCommitmentSelectOptions(pendingRows),
      })),
      row(
        button({ id: "pending:mark_pick", label: "Mark another pending", style: BTN_PRIMARY }),
        button({ id: "pending:resync", label: "Resync", style: BTN_SECONDARY, emoji: "🔄" }),
      ),
      viewNavRow("pending"),
      viewAuxRow("pending"),
    ],
  };
}

function asCommitmentListItem(row: DiscordCommitmentListRow): DiscordCommitmentListItem {
  return {
    id: row.id,
    publicCode: row.publicCode,
    projectName: row.projectName,
    personLabel: commitmentDisplayName(row.personLabel, 80),
    amount: row.amount,
    currency: row.currency,
    paid: row.paid,
    pending: row.pending,
    remaining: row.remaining,
    status: row.status,
    agreementNeedsReview: row.agreementNeedsReview,
    dueDate: row.dueDate,
  };
}

function sortCommitmentRows(rows: DiscordCommitmentListRow[]): DiscordCommitmentListRow[] {
  const bucket = (row: DiscordCommitmentListRow) => {
    if (row.agreementNeedsReview) return 0;
    if (row.status === "APPROVED" || row.status === "PLANNED") return 1;
    if (row.pending > 0) return 2;
    if (row.status === "PAID") return 3;
    return 4;
  };
  return [...rows].sort((a, b) => {
    const bucketDiff = bucket(a) - bucket(b);
    if (bucketDiff !== 0) return bucketDiff;
    const da = a.dueDate ?? "9999-12-31";
    const db = b.dueDate ?? "9999-12-31";
    const dateDiff = String(da).localeCompare(String(db));
    if (dateDiff !== 0) return dateDiff;
    return a.personLabel.localeCompare(b.personLabel);
  });
}

function commitmentSelectOptions(rows: DiscordCommitmentListRow[]): DiscordSelectOption[] {
  return rows.slice(0, 25).map((row) => ({
    label: clipLabel(commitmentDisplayName(row.personLabel, 90), 90),
    value: row.id,
    description: clipLabel(`${row.status} - ${row.projectName} - left ${formatNativeMoney(row.remaining, row.currency)}`, 95),
  }));
}

function pendingCommitmentSelectOptions(rows: Array<{
  commitmentId: string;
  personLabel: string;
  projectName: string;
  amount: number;
  currency: string;
}>): DiscordSelectOption[] {
  return rows.slice(0, 25).map((row) => ({
    label: clipLabel(commitmentDisplayName(row.personLabel, 90), 90),
    value: row.commitmentId,
    description: clipLabel(`${row.projectName} - ${formatNativeMoney(row.amount, row.currency)} pending`, 95),
  }));
}

function commitmentsStatusButtons(sessionKey: string, status: CommitmentsPanelStatus): DiscordActionRow[] {
  return [
    row(
      button({ id: `commitments:status:${sessionKey}:ALL`, label: "All", style: status === "ALL" ? BTN_SUCCESS : BTN_SECONDARY }),
      button({ id: `commitments:status:${sessionKey}:NEEDS_REVIEW`, label: "Needs review", style: status === "NEEDS_REVIEW" ? BTN_SUCCESS : BTN_SECONDARY }),
      button({ id: `commitments:status:${sessionKey}:APPROVED`, label: "Approved", style: status === "APPROVED" ? BTN_SUCCESS : BTN_SECONDARY }),
      button({ id: `commitments:status:${sessionKey}:PLANNED`, label: "Planned", style: status === "PLANNED" ? BTN_SUCCESS : BTN_SECONDARY }),
    ),
    row(
      button({ id: `commitments:status:${sessionKey}:PAID`, label: "Paid", style: status === "PAID" ? BTN_SUCCESS : BTN_SECONDARY }),
      button({ id: `commitments:status:${sessionKey}:PENDING`, label: "Pending", style: status === "PENDING" ? BTN_SUCCESS : BTN_SECONDARY }),
      button({ id: `commitments:status:${sessionKey}:CANCELLED`, label: "Cancelled", style: status === "CANCELLED" ? BTN_SUCCESS : BTN_SECONDARY }),
      button({ id: `commitments:search:${sessionKey}`, label: "Search text", style: BTN_SECONDARY }),
      button({ id: `commitments:clear:${sessionKey}`, label: "Clear", style: BTN_SECONDARY }),
    ),
  ];
}

function commitmentsProjectOptions(projectsList: DiscordBudgetProject[], selectedProjectId: string | null): DiscordSelectOption[] {
  return [
    {
      label: "All projects",
      value: "__all__",
      description: "No project filter",
      default: !selectedProjectId,
    },
    ...projectsList.slice(0, 24).map((project) => ({
      label: clipLabel(formatDiscordProjectLabel(project), 80),
      value: project.id,
      description: clipLabel(
        `${project.status}${project.isOverhead ? " - overhead" : ""} - ${project.studioName} - left ${fmtCompactUsd(project.remaining)}`,
        95,
      ),
      default: selectedProjectId === project.id,
    })),
  ];
}

function commitmentsSearchModal(sessionKey: string, currentSearch: string): DiscordModalPayload {
  return {
    custom_id: `${MODAL_COMMITMENTS_SEARCH_PREFIX}${sessionKey}`,
    title: "Commitments search",
    components: [
      textInput({
        id: "search",
        label: "Search text",
        placeholder: "Project, person, role, or status",
        required: false,
        maxLength: 60,
        value: currentSearch,
      }),
    ],
  };
}

async function commitmentsView(
  ctx: ViewCtx,
  opts?: { sessionKey?: string; state?: Partial<CommitmentsPanelState> },
): Promise<DiscordPayload> {
  const sessionKey = opts?.sessionKey ?? await createCommitmentsPanelSession() ?? "adhoc";
  const sessionState = opts?.state
    ? normalizeCommitmentsPanelState(opts.state)
    : normalizeCommitmentsPanelState(await loadCommitmentsPanelState(sessionKey));
  if (sessionKey !== "adhoc") {
    await saveCommitmentsPanelState(sessionKey, sessionState);
  }

  const [rawRows, projectsList] = await Promise.all([
    getDiscordCommitments({
      status: sessionState.status === "ALL" ? undefined : sessionState.status,
      search: sessionState.search || undefined,
      projectId: sessionState.projectId ?? undefined,
      limit: 250,
    }),
    getAdminOrderedProjects(),
  ]);
  const rows = sortCommitmentRows(rawRows);
  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(sessionState.page, totalPages - 1);
  const slice = rows.slice(page * pageSize, page * pageSize + pageSize);
  const totalOpen = rows.filter((row) => row.status === "APPROVED" || row.status === "PLANNED").length;
  const totalReview = rows.filter((row) => row.agreementNeedsReview).length;
  const totalPending = rows.filter((row) => row.pending > 0).length;
  const activeProject = projectsList.find((project) => project.id === sessionState.projectId) ?? null;

  return {
    embeds: [
      makeEmbed(ctx, {
        title: "Commitments",
        description: `Stacked view · page ${page + 1} of ${totalPages} · ${relTs(new Date())}`,
        color: totalReview > 0 ? COLOR_GOLD : COLOR_FOREST,
        fields: [
          { name: "Showing", value: String(rows.length), inline: true },
          { name: "Open", value: String(totalOpen), inline: true },
          { name: "Needs review", value: String(totalReview), inline: true },
          { name: "Pending", value: String(totalPending), inline: true },
          { name: "Status", value: sessionState.status === "ALL" ? "All" : sessionState.status.replaceAll("_", " "), inline: true },
          { name: "Project", value: clip(activeProject ? formatDiscordProjectLabel(activeProject) : "All projects", 40), inline: true },
          { name: "Search", value: clip(sessionState.search || "_None_", 40), inline: true },
        ],
        ...thumbnail(ctx, ASSET_PANEL_THUMB),
      }),
      makeEmbed(ctx, {
        title: "Rows",
        color: COLOR_CANOPY,
        description: slice.length > 0
          ? slice.map((row) => formatCommitmentListItem(asCommitmentListItem(row))).join("\n\n")
          : "No commitments match that filter.",
      }),
    ],
    components: [
      ...(slice.length > 0 ? [selectRow(stringSelect({ id: `commitment:select:${sessionKey}`, placeholder: "Open a commitment...", options: commitmentSelectOptions(slice) }))] : []),
      selectRow(stringSelect({ id: `commitments:project:${sessionKey}`, placeholder: "Filter by project...", options: commitmentsProjectOptions(projectsList, sessionState.projectId) })),
      ...commitmentsStatusButtons(sessionKey, sessionState.status),
      row(
        button({ id: `commitments:page:${sessionKey}:${page - 1}`, label: "Previous", style: BTN_SECONDARY, disabled: page <= 0 }),
        button({ id: `commitments:page:${sessionKey}:${page + 1}`, label: "Next", style: BTN_SECONDARY, disabled: page >= totalPages - 1 }),
      ),
      viewNavRow("commitments"),
      viewAuxRow("commitments"),
    ],
  };
}

async function findDiscordCommitment(codeOrId: string): Promise<DiscordCommitmentListRow | null> {
  const key = codeOrId.trim().toLowerCase();
  if (!key) return null;
  const rows = await getDiscordCommitments({ limit: 500 });
  return rows.find((row) => row.id.toLowerCase() === key || row.publicCode?.toLowerCase() === key) ?? null;
}

type PaymentInitiationView = {
  id: string;
  commitmentId: string;
  projectId: string;
  channelId: string;
  messageId: string | null;
  hireDiscordUserId: string;
  hireDisplayName: string;
  initiatedByDiscordUserId: string | null;
  hireProvidedAt: Date | null;
  hirePaymentDetails: string | null;
  ownerApprovedAt: Date | null;
  ownerApprovedByDiscordUserId: string | null;
  coffeeNotifiedAt: Date | null;
  coffeePaidAt: Date | null;
  coffeePaidByDiscordUserId: string | null;
  ownerNotifiedAt: Date | null;
  ownerCompletedAt: Date | null;
  ownerCompletedByDiscordUserId: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

async function loadHireForCommitment(commitmentId: string): Promise<{ discordUserId: string; displayName: string } | null> {
  const db = getDb();
  const [membership] = await db
    .select({
      discordUserId: developerProjectMemberships.discordUserId,
      displayName: discordUsers.displayName,
      username: discordUsers.username,
      globalName: discordUsers.globalName,
    })
    .from(developerProjectMemberships)
    .innerJoin(discordUsers, eq(developerProjectMemberships.discordUserId, discordUsers.id))
    .where(eq(developerProjectMemberships.linkedCommitmentId, commitmentId))
    .limit(1);

  if (!membership?.discordUserId) return null;
  return {
    discordUserId: membership.discordUserId,
    displayName:
      membership.displayName?.trim() ||
      membership.globalName?.trim() ||
      membership.username?.trim() ||
      membership.discordUserId,
  };
}

function aggregatePendingCommitmentRows(rows: PendingPaymentRow[]): PendingCommitmentRow[] {
  const activeRows = rows.filter((row) => row.status === "Pending" && row.commitmentStatus !== "PAID" && row.commitmentStatus !== "CANCELLED");
  const byCommitment = new Map<string, PendingCommitmentRow>();
  for (const row of activeRows) {
    const existing = byCommitment.get(row.commitmentId);
    if (!existing) {
      byCommitment.set(row.commitmentId, { ...row, amount: row.amount });
      continue;
    }
    existing.amount += row.amount;
    const existingTime = new Date(existing.paidAt).getTime();
    const rowTime = new Date(row.paidAt).getTime();
    if (rowTime >= existingTime) {
      existing.id = row.id;
      existing.paidAt = row.paidAt;
      existing.method = row.method;
      existing.reference = row.reference;
      existing.notes = row.notes;
      existing.publicCode = row.publicCode;
      existing.personLabel = row.personLabel;
      existing.projectId = row.projectId;
      existing.projectName = row.projectName;
      existing.studioName = row.studioName;
      existing.commitmentStatus = row.commitmentStatus;
    }
  }
  return [...byCommitment.values()].sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
}

type PendingProjectLink = {
  projectId: string;
  channelId: string | null;
  agreementThreadId: string | null;
};

async function getPendingProjectLinkMap(projectIds: string[]): Promise<Map<string, PendingProjectLink>> {
  const uniqueProjectIds = [...new Set(projectIds.filter(Boolean))];
  if (uniqueProjectIds.length === 0) return new Map();

  const db = getDb();
  const links = await db
    .select({
      projectId: projectDiscordLinks.projectId,
      channelId: projectDiscordLinks.channelId,
      agreementThreadId: projectDiscordLinks.agreementThreadId,
      updatedAt: projectDiscordLinks.updatedAt,
    })
    .from(projectDiscordLinks)
    .where(inArray(projectDiscordLinks.projectId, uniqueProjectIds))
    .orderBy(desc(projectDiscordLinks.updatedAt));

  const map = new Map<string, PendingProjectLink>();
  for (const link of links) {
    const existing = map.get(link.projectId);
    const score = (link.agreementThreadId ? 2 : 0) + (link.channelId ? 1 : 0);
    const existingScore = existing ? (existing.agreementThreadId ? 2 : 0) + (existing.channelId ? 1 : 0) : -1;
    if (!existing || score > existingScore) {
      map.set(link.projectId, {
        projectId: link.projectId,
        channelId: link.channelId,
        agreementThreadId: link.agreementThreadId,
      });
    }
  }
  return map;
}

function pendingLinkLabel(link: PendingProjectLink | undefined): string {
  if (link?.agreementThreadId) return `<#${link.agreementThreadId}>`;
  if (link?.channelId) return `<#${link.channelId}>`;
  return "_No linked Discord thread_";
}

async function pendingPaymentsBoardPayload(ctx: ViewCtx): Promise<DiscordPayload> {
  const rows = await getPendingPaymentsForDiscord();
  const pendingRows = aggregatePendingCommitmentRows(rows);
  const pendingCount = pendingRows.length;
  const rate = await getRobuxToUsdRate();
  const pendingTotal = pendingRows.reduce((sum, row) => sum + amountToUsd(row.amount, row.currency, rate), 0);
  const projectLinks = await getPendingProjectLinkMap(pendingRows.map((row) => row.projectId));

  if (pendingCount === 0) {
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Pending payments board",
          description: `No pending payments right now · ${relTs(new Date())}`,
          color: COLOR_CANOPY,
          fields: [
            { name: "Pending", value: "0", inline: true },
            { name: "Total", value: formatUsd(0), inline: true },
          ],
          ...thumbnail(ctx, ASSET_FOREST_MARK),
        }),
      ],
      components: [
        row(
          button({ id: "pending:resync", label: "Resync", style: BTN_SECONDARY, emoji: "🔄" }),
        ),
      ],
    };
  }

  const visibleRows = pendingRows.slice(0, 10);
  const itemFields = visibleRows.map((payment, index) => {
    const header = `${index + 1}. ${clip(commitmentDisplayName(payment.personLabel, 48), 48)} · ${formatNativeMoney(payment.amount, payment.currency)}`;
    const details = [
      `Project: ${clip(payment.projectName, 70)}`,
      `Thread: ${pendingLinkLabel(projectLinks.get(payment.projectId))}`,
      `Method: ${clip(payment.method ?? "Unknown", 60)}`,
      `Payment info: ${clip(payment.notes?.trim() || payment.reference?.trim() || "_No payment info saved_", 220)}`,
    ];
    if (payment.reference?.trim()) {
      details.push(`Reference: ${clip(payment.reference.trim(), 120)}`);
    }
    if (payment.publicCode) {
      details.push(`Commitment: ${payment.publicCode}`);
    }
    return {
      name: header,
      value: details.join("\n"),
      inline: false,
    };
  });

  const remaining = pendingRows.length - visibleRows.length;
  return {
    embeds: [
      makeEmbed(ctx, {
        title: "Pending payments board",
        description: `Coffee queue for payouts waiting to be sent · ${relTs(new Date())}`,
        color: COLOR_GOLD,
        fields: [
          { name: "Pending", value: heroNumber(String(pendingCount), "payment requests", ANSI.BOLD_YELLOW), inline: true },
          { name: "Total", value: heroNumber(fmtCompactUsd(pendingTotal), "awaiting payment", ANSI.BOLD_YELLOW), inline: true },
          ...(remaining > 0 ? [{ name: "More", value: `${remaining} additional payment${remaining === 1 ? "" : "s"} not shown here`, inline: true }] : []),
          ...itemFields,
        ],
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      }),
    ],
    components: [
      row(
        button({ id: "pending:resync", label: "Resync", style: BTN_SECONDARY, emoji: "🔄" }),
      ),
    ],
  };
}

async function linkHireToCommitment(discordUserId: string, projectId: string, commitmentId: string): Promise<void> {
  const db = getDb();
  await db.insert(discordUsers).values({
    id: discordUserId,
    developerState: "unknown",
    lastSeenAt: new Date(),
    updatedAt: new Date(),
  }).onConflictDoNothing();

  await db
    .insert(developerProjectMemberships)
    .values({
      discordUserId,
      projectId,
      linkedCommitmentId: commitmentId,
      detectedSource: "payment_initiation",
      isActive: true,
    })
    .onConflictDoUpdate({
      target: [developerProjectMemberships.discordUserId, developerProjectMemberships.projectId],
      set: {
        linkedCommitmentId: commitmentId,
        detectedSource: "payment_initiation",
        isActive: true,
        updatedAt: new Date(),
      },
    });
}

function userSelect(opts: {
  id: string;
  placeholder?: string;
  minValues?: number;
  maxValues?: number;
  disabled?: boolean;
}): DiscordUserSelect {
  return {
    type: 5,
    custom_id: opts.id,
    placeholder: opts.placeholder,
    min_values: opts.minValues ?? 1,
    max_values: opts.maxValues ?? 1,
    ...(opts.disabled ? { disabled: true } : {}),
  };
}

async function getPaymentInitiationById(initiationId: string): Promise<PaymentInitiationView | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: paymentInitiations.id,
      commitmentId: paymentInitiations.commitmentId,
      projectId: paymentInitiations.projectId,
      channelId: paymentInitiations.channelId,
      messageId: paymentInitiations.messageId,
      hireDiscordUserId: paymentInitiations.hireDiscordUserId,
      initiatedByDiscordUserId: paymentInitiations.initiatedByDiscordUserId,
      hireProvidedAt: paymentInitiations.hireProvidedAt,
      hirePaymentDetails: paymentInitiations.hirePaymentDetails,
      ownerApprovedAt: paymentInitiations.ownerApprovedAt,
      ownerApprovedByDiscordUserId: paymentInitiations.ownerApprovedByDiscordUserId,
      coffeeNotifiedAt: paymentInitiations.coffeeNotifiedAt,
      coffeePaidAt: paymentInitiations.coffeePaidAt,
      coffeePaidByDiscordUserId: paymentInitiations.coffeePaidByDiscordUserId,
      ownerNotifiedAt: paymentInitiations.ownerNotifiedAt,
      ownerCompletedAt: paymentInitiations.ownerCompletedAt,
      ownerCompletedByDiscordUserId: paymentInitiations.ownerCompletedByDiscordUserId,
      status: paymentInitiations.status,
      createdAt: paymentInitiations.createdAt,
      updatedAt: paymentInitiations.updatedAt,
      hireDisplayName: discordUsers.displayName,
      hireUsername: discordUsers.username,
      hireGlobalName: discordUsers.globalName,
    })
    .from(paymentInitiations)
    .innerJoin(discordUsers, eq(paymentInitiations.hireDiscordUserId, discordUsers.id))
    .where(eq(paymentInitiations.id, initiationId))
    .limit(1);
  if (!row) return null;
  return {
    ...row,
    hireDisplayName:
      row.hireDisplayName?.trim() ||
      row.hireGlobalName?.trim() ||
      row.hireUsername?.trim() ||
      row.hireDiscordUserId,
  };
}

function paymentInitiationReadyForOwner(initiation: PaymentInitiationView): boolean {
  return !!initiation.hireProvidedAt && !!initiation.ownerApprovedAt && !initiation.ownerCompletedAt;
}

type PaymentInitiationMethod = "paypal" | "wise" | "solana" | "robux" | "other";

function parsePaymentInitiationMethod(value: string): PaymentInitiationMethod | null {
  return value === "paypal" || value === "wise" || value === "solana" || value === "robux" || value === "other" ? value : null;
}

function paymentInitiationMethodLabel(method: PaymentInitiationMethod): string {
  if (method === "paypal") return "PayPal";
  if (method === "wise") return "Wise";
  if (method === "solana") return "Crypto via Solana";
  if (method === "robux") return "Robux via Roblox Group";
  return "Other";
}

function buildPaymentInitiationMessage(
  ctx: ViewCtx,
  item: DiscordCommitmentListRow,
  initiation: PaymentInitiationView,
): DiscordPayload {
  const hireDone = !!initiation.hireProvidedAt;
  const ownerApproved = !!initiation.ownerApprovedAt;
  const ownerCompleted = !!initiation.ownerCompletedAt;
  const activeAmount = item.pending > 0.005 ? item.pending : item.remaining;
  const detailsPreview = initiation.hirePaymentDetails?.trim()
    ? clip(initiation.hirePaymentDetails.trim(), 300)
    : "_Waiting on payment details._";

  return {
    embeds: [
      makeEmbed(ctx, {
        title: `Initiate payment · ${clip(commitmentDisplayName(item.personLabel, 60), 80)}`,
        description: "Live payment status. This card updates as each payout step is completed.",
        color: ownerCompleted ? COLOR_CANOPY : paymentInitiationReadyForOwner(initiation) ? COLOR_GOLD : COLOR_FOREST,
        fields: [
          { name: "Commitment", value: item.publicCode ? `${commitmentDisplayName(item.personLabel, 40)}\n\`${item.publicCode}\`` : commitmentDisplayName(item.personLabel, 40), inline: true },
          { name: "Project", value: clip(item.projectName, 40), inline: true },
          { name: "Payment amount", value: formatNativeMoney(activeAmount, item.currency), inline: true },
          { name: "1. Hire details", value: hireDone ? `✅ <@${initiation.hireDiscordUserId}> entered payment details.` : `⬜ Waiting on <@${initiation.hireDiscordUserId}>`, inline: false },
          { name: "2. Owner approval", value: ownerApproved ? `✅ Approved by <@${initiation.ownerApprovedByDiscordUserId ?? ""}>.` : "⬜ Waiting on owner approval", inline: false },
          { name: "3. Owner completion", value: ownerCompleted ? `✅ Completed by <@${initiation.ownerCompletedByDiscordUserId ?? "owner"}>.` : paymentInitiationReadyForOwner(initiation) ? "🟨 Waiting on an owner to mark payment complete." : "⬜ Waiting until steps 1 and 2 are done", inline: false },
          { name: "Payment details", value: detailsPreview, inline: false },
        ],
        ...thumbnail(ctx, ASSET_LOGO),
      }),
    ],
    components: [
      row(
        button({ id: `initiate:details:${initiation.id}`, label: "Enter payment details", style: hireDone ? BTN_SUCCESS : BTN_PRIMARY, emoji: "📝", disabled: ownerCompleted }),
        button({ id: `initiate:owner:${initiation.id}`, label: ownerApproved ? "Owner approved" : "Owner approve", style: ownerApproved ? BTN_SUCCESS : BTN_SECONDARY, emoji: "✅", disabled: ownerCompleted }),
        button({ id: `initiate:paid:${initiation.id}`, label: ownerCompleted ? "Payment complete" : "Mark payment complete", style: ownerCompleted ? BTN_SUCCESS : BTN_SECONDARY, emoji: "✅", disabled: !paymentInitiationReadyForOwner(initiation) || ownerCompleted }),
      ),
    ],
  };
}

function paymentInitiationInstructionsMessage(
  ctx: ViewCtx,
  initiation: PaymentInitiationView,
): DiscordPayload {
  return {
    content: `Payment initiation started for <@${initiation.hireDiscordUserId}>.`,
    embeds: [
      makeEmbed(ctx, {
        title: "Payment initiation · instructions",
        description: "This is the permanent payout guide. Use the live status card below to complete each step.",
        color: COLOR_AZURE,
        fields: [
          { name: "1. Hire details", value: "The hire selects **Enter payment details** on the live status card and supplies their payment information.", inline: false },
          { name: "2. Owner approval", value: "An owner verifies the details and selects **Owner approve**.", inline: false },
          { name: "3. Owner completion", value: "An owner sends or verifies the payment and selects **Mark payment complete**.", inline: false },
          { name: "Payment standard", value: "Use one of the supported methods shown when the hire enters payment details. Use Other only when none of the supported methods work.", inline: false },
        ],
        ...thumbnail(ctx, ASSET_LOGO),
      }),
    ],
    allowed_mentions: { users: [initiation.hireDiscordUserId], parse: [] },
  };
}

function paymentInitiationMethodPrompt(initiationId: string, ctx: ViewCtx, allowRobux: boolean): DiscordPayload {
  return {
    flags: EPHEMERAL,
    embeds: [
      makeEmbed(ctx, {
        title: "Choose payment method",
        description:
          "Enter your payment details. We accept PayPal, Wise, crypto via Solana, or Robux through a Roblox Group. Please include the exact account, wallet, or Roblox Group information needed to send payment.",
        color: COLOR_AZURE,
        fields: [
          { name: "Supported methods", value: allowRobux ? "PayPal, Wise, crypto via Solana, or Robux via Roblox Group" : "PayPal, Wise, or crypto via Solana", inline: true },
          { name: "Exception", value: "Use Other only if none of the supported methods work for you.", inline: true },
          { name: "Links", value: "If your payment method supports links, you can paste the direct payment link.", inline: false },
        ],
      }),
    ],
    components: [
      row(
        button({ id: `initiate:method:${initiationId}:paypal`, label: "PayPal", style: BTN_PRIMARY }),
        button({ id: `initiate:method:${initiationId}:wise`, label: "Wise", style: BTN_PRIMARY }),
        button({ id: `initiate:method:${initiationId}:solana`, label: "Solana crypto", style: BTN_PRIMARY }),
        ...(allowRobux ? [button({ id: `initiate:method:${initiationId}:robux`, label: "Robux Group", style: BTN_PRIMARY })] : []),
        button({ id: `initiate:method:${initiationId}:other`, label: "Other", style: BTN_SECONDARY }),
      ),
    ],
  };
}

function paymentInitiationStructuredModal(
  initiationId: string,
  method: PaymentInitiationMethod,
): DiscordModalPayload {
  const methodLabel = paymentInitiationMethodLabel(method);
  const detailLabel =
    method === "paypal"
      ? "PayPal email, username, or payment link"
        : method === "wise"
          ? "Wise email, payment link, or recipient details"
          : method === "solana"
            ? "Solana wallet address"
            : "Account, payment link, or wallet details";
  const detailPlaceholder =
    method === "paypal"
      ? "name@example.com, @username, or a PayPal payment link"
        : method === "wise"
          ? "Wise email, payment link, or exact recipient details"
          : method === "solana"
            ? "Solana wallet address (base58)"
            : method === "robux"
              ? "Roblox username and Roblox Group payout details"
            : "Exact details needed to send payment";

  return {
    custom_id: `${MODAL_INITIATE_DETAILS_PREFIX}${initiationId}:${method}`,
    title: "Payment details",
    components: [
      textInput({
        id: "method",
        label: "Preferred payment method",
        value: methodLabel,
        maxLength: 40,
      }),
      textInput({
        id: "payment_target",
        label: detailLabel,
        placeholder: detailPlaceholder,
        maxLength: 200,
      }),
      textInput({
        id: "note",
        label: "Optional extra instructions",
        style: TEXT_INPUT_PARAGRAPH,
        placeholder: method === "other" ? "Explain exactly how to pay you." : "Optional note if needed",
        required: false,
        maxLength: 500,
      }),
    ],
  };
}

function paymentInitiationLinkUserPrompt(ctx: ViewCtx, item: DiscordCommitmentListRow): DiscordPayload {
  return {
    flags: EPHEMERAL,
    embeds: [
      makeEmbed(ctx, {
        title: "Link hire to this commitment",
        description: `This commitment is not linked to a Discord user yet. Pick the hire now, and I'll continue the payment initiation flow.`,
        color: COLOR_GOLD,
        fields: [
          { name: "Commitment", value: item.publicCode ? `${commitmentDisplayName(item.personLabel, 40)}\n\`${item.publicCode}\`` : commitmentDisplayName(item.personLabel, 40), inline: true },
          { name: "Project", value: clip(item.projectName, 40), inline: true },
          { name: "Amount left", value: formatNativeMoney(item.remaining, item.currency), inline: true },
        ],
      }),
    ],
    components: [
      row(userSelect({ id: `initiate:linkpick:${item.id}`, placeholder: "Pick the Discord user for this commitment..." })),
    ],
  };
}

async function commitmentPanelView(commitmentId: string, ctx: ViewCtx, opts?: { source?: "review" }): Promise<DiscordPayload> {
  const rows = await getDiscordCommitments({ limit: 500 });
  const item = rows.find((row) => row.id === commitmentId || row.publicCode === commitmentId) ?? null;
  if (!item) return errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD);
  const canPay = item.remaining > 0.005 && item.status !== "CANCELLED";
  const identity = describeDiscordCommitmentIdentity(item.personLabel);

  return {
    embeds: [
      makeEmbed(ctx, {
        title: clip(identity.primaryLabel || commitmentDisplayName(item.personLabel, 80), 80),
        description: formatCommitmentListItem(asCommitmentListItem(item)),
        color: item.agreementNeedsReview ? COLOR_GOLD : item.status === "PAID" ? COLOR_CANOPY : COLOR_FOREST,
        fields: [
          { name: "Type", value: identity.typeLabel, inline: true },
          { name: "Person", value: identity.person ?? "_None_", inline: true },
          { name: "Position", value: identity.position ?? "_None_", inline: true },
          { name: "Budget item", value: identity.budgetItemName ?? item.filledOpenRoleName ?? "_None_", inline: true },
          { name: "Review", value: item.agreementNeedsReview ? "Needs review" : "Review done", inline: true },
          { name: "Open item", value: item.filledOpenRoleName ?? "_None_", inline: true },
          { name: "Project", value: clip(item.projectName, 60), inline: true },
          { name: "Due", value: item.dueDate ? `${shortCalendar(item.dueDate)}\n${relTs(item.dueDate)}` : "_Not set_", inline: true },
          { name: "Notes", value: item.notes ? clip(item.notes, 200) : "_None_", inline: false },
        ],
        ...thumbnail(ctx, ASSET_LOGO),
      }),
    ],
    components: [
      row(
        button({ id: `commitment:status:${item.id}:PLANNED`, label: "Planned", style: item.status === "PLANNED" ? BTN_SUCCESS : BTN_SECONDARY }),
        button({ id: `commitment:status:${item.id}:APPROVED`, label: "Approved", style: item.status === "APPROVED" ? BTN_SUCCESS : BTN_SECONDARY }),
        button({ id: `commitment:pending:${item.id}`, label: "Pending", style: BTN_SECONDARY, disabled: !canPay }),
        button({ id: `commitment:paid:${item.id}`, label: "Paid", style: item.status === "PAID" ? BTN_SUCCESS : BTN_SECONDARY, disabled: !canPay }),
      ),
      row(
        button({ id: `commitment:review:${item.id}:1${opts?.source === "review" ? ":review" : ""}`, label: "Needs review", style: item.agreementNeedsReview ? BTN_SUCCESS : BTN_SECONDARY }),
        button({ id: `commitment:review:${item.id}:0${opts?.source === "review" ? ":review" : ""}`, label: "Review done", style: !item.agreementNeedsReview ? BTN_SUCCESS : BTN_SECONDARY }),
        button({ id: `commitment:edit:${item.id}${opts?.source === "review" ? ":review" : ""}`, label: "Edit", style: BTN_SECONDARY }),
        button({ id: `commitment:status:${item.id}:CANCELLED`, label: "Cancel", style: BTN_SECONDARY }),
      ),
      ...(opts?.source === "review"
        ? [row(
            button({ id: "v:review", label: "Back to reviews", style: BTN_SECONDARY }),
            button({ id: "v:commitments:0", label: "Commitments", style: BTN_SECONDARY }),
          )]
        : []),
      viewNavRow("commitment"),
    ],
  };
}

async function setCommitmentStatus(commitmentId: string, status: "APPROVED" | "PLANNED" | "CANCELLED", ctx: ViewCtx): Promise<DiscordPayload> {
  const db = getDb();
  const [existing] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!existing) return errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD);
  await clearPendingPaymentsForCommitment(commitmentId);
  await db.update(commitments).set({ status, updatedAt: new Date() }).where(eq(commitments.id, commitmentId));
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath(`/admin/projects/${existing.projectId}`);
  void syncPendingPaymentsBoard();
  return commitmentPanelView(commitmentId, ctx);
}

async function setCommitmentReview(commitmentId: string, needsReview: boolean, ctx: ViewCtx, opts?: { source?: "review" }): Promise<DiscordPayload> {
  const db = getDb();
  const [existing] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!existing) return errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD);
  await db.update(commitments).set({ agreementNeedsReview: needsReview, updatedAt: new Date() }).where(eq(commitments.id, commitmentId));
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath(`/admin/projects/${existing.projectId}`);
  return commitmentPanelView(commitmentId, ctx, opts);
}

async function clearPendingPaymentsForCommitment(commitmentId: string): Promise<void> {
  const db = getDb();
  await db
    .delete(payments)
    .where(and(eq(payments.commitmentId, commitmentId), eq(payments.status, "Pending")));
}

async function saveDiscordPayment(commitmentId:string, values:Omit<PaymentValues,'paidAt'>, ctx:ViewCtx, initiationId?:string) {
  if(!ctx.requestId) throw new Error('Payment request identity is missing.');
  const db=getDb();
  const [c]=await db.select().from(commitments).where(eq(commitments.id,commitmentId)).limit(1);
  if(!c) throw new Error('Agreement not found.');
  const rows=await db.select().from(payments).where(eq(payments.commitmentId,commitmentId));
  const pending=rows.find(row=>row.status==='Pending');
  const key=createHash('sha256').update(ctx.requestId+':'+commitmentId).digest('hex');
  const id=[key.slice(0,8),key.slice(8,12),key.slice(12,16),key.slice(16,20),key.slice(20,32)].join('-');
  const paidAt=new Date(Number((BigInt(ctx.requestId)>>BigInt(22))+BigInt(1420070400000))).toISOString();
  const paid=rows.filter(row=>row.status==='Recorded').reduce((sum,row)=>sum+Number(row.amount),0);
  await mutatePayment({kind:pending?'update':'create',requestKey:id,initiationId,paymentId:pending?.id??id,commitmentId,projectId:c.projectId,
    actorLabel:ctx.userId?'Discord '+ctx.userId:'Discord',actorUserId:ctx.userId,
    values:{...values,paidAt},expected:pending?paymentVersion(pending):undefined,expectedRemaining:Math.max(Number(c.amount)-paid,0)});
}

async function createCommitmentPayment(opts: {
  commitmentId: string;
  status: "Recorded" | "Pending";
  amount?: number | null;
  method?: string | null;
  reference?: string | null;
}, ctx: ViewCtx): Promise<DiscordPayload> {
  const item = await findDiscordCommitment(opts.commitmentId);
  if (!item) return errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD);
  const amount = opts.amount ?? item.remaining;
  if (!Number.isFinite(amount) || amount <= 0.005) {
    return errorPayload(ctx, "Nothing to pay", "This commitment does not have a remaining balance.", COLOR_GOLD);
  }
  await saveDiscordPayment(item.id,{amount:amount.toFixed(2),status:opts.status,method:opts.method?.trim()||null,reference:opts.reference?.trim()||null,notes:null},ctx);
  revalidatePath("/admin");
  revalidatePath("/admin/payments");
  revalidatePath("/admin/commitments");
  revalidatePath(`/admin/projects/${item.projectId}`);
  void syncPendingPaymentsBoard();
  return commitmentPanelView(item.id, ctx);
}

type CommitmentQuickAction =
  | { kind: "panel" }
  | { kind: "pending"; amount?: number | null; method?: string | null }
  | { kind: "paid"; amount?: number | null; method?: string | null; reference?: string | null }
  | { kind: "status"; status: "APPROVED" | "PLANNED" | "CANCELLED" }
  | { kind: "review"; needsReview: boolean };

function commitmentActionSelectId(action: CommitmentQuickAction): string {
  if (action.kind === "status") return `commitment:pick:status:${action.status}`;
  if (action.kind === "review") return `commitment:pick:review:${action.needsReview ? "1" : "0"}`;
  return `commitment:pick:${action.kind}`;
}

function commitmentActionLabel(action: CommitmentQuickAction): string {
  if (action.kind === "panel") return "Open commitment";
  if (action.kind === "pending") return "Mark pending";
  if (action.kind === "paid") return "Mark paid";
  if (action.kind === "status") return `Set ${action.status.toLowerCase()}`;
  return action.needsReview ? "Mark needs review" : "Mark review done";
}

async function createPaymentInitiationAction(
  commitmentId: string,
  channelId: string,
  ctx: ViewCtx,
  opts?: { linkedHireDiscordUserId?: string | null },
): Promise<DiscordPayload> {
  const item = await findDiscordCommitment(commitmentId);
  if (!item) return errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD);
  if (item.remaining <= 0.005 || item.status === "CANCELLED" || item.status === "PAID") {
    return errorPayload(ctx, "Not payable", "That commitment does not have an open amount to initiate.", COLOR_GOLD);
  }

  if (opts?.linkedHireDiscordUserId) {
    await linkHireToCommitment(opts.linkedHireDiscordUserId, item.projectId, item.id);
  }

  const hire = await loadHireForCommitment(item.id);
  if (!hire) {
    return paymentInitiationLinkUserPrompt(ctx, item);
  }

  const db = getDb();
  const [existing] = await db
    .select({ id: paymentInitiations.id })
    .from(paymentInitiations)
    .where(and(eq(paymentInitiations.commitmentId, item.id), isNull(paymentInitiations.ownerCompletedAt)))
    .limit(1);
  if (existing?.id) {
    const initiation = await getPaymentInitiationById(existing.id);
    if (!initiation) return errorPayload(ctx, "Initiation missing", "The existing initiation record could not be loaded.", COLOR_GOLD);
    return {
      flags: EPHEMERAL,
      embeds: [
        makeEmbed(ctx, {
          title: "Payment initiation already active",
          description: `There is already an active initiation for **${commitmentDisplayName(item.personLabel, 50)}** in this channel.`,
          color: COLOR_GOLD,
        }),
      ],
    };
  }

  await db.insert(discordUsers).values({
    id: hire.discordUserId,
    displayName: hire.displayName,
    username: hire.displayName,
    developerState: "unknown",
    lastSeenAt: new Date(),
    updatedAt: new Date(),
  }).onConflictDoNothing();

  const [created] = await db
    .insert(paymentInitiations)
    .values({
      commitmentId: item.id,
      projectId: item.projectId,
      hireDiscordUserId: hire.discordUserId,
      initiatedByDiscordUserId: ctx.userId,
      channelId,
      status: "awaiting_hire",
    })
    .returning({ id: paymentInitiations.id });
  const initiation = await getPaymentInitiationById(created.id);
  if (!initiation) return errorPayload(ctx, "Initiation failed", "The payment initiation could not be loaded after creation.", COLOR_DANGER);
  const message = buildPaymentInitiationMessage(ctx, item, initiation);
  await discordBotWrite(`/channels/${channelId}/messages`, "POST", paymentInitiationInstructionsMessage(ctx, initiation));
  const posted = await discordBotWrite(`/channels/${channelId}/messages`, "POST", {
    content: "Live payment status",
    embeds: message.embeds,
    components: message.components,
    allowed_mentions: { parse: [] },
  });
  if (posted?.id) {
    await db
      .update(paymentInitiations)
      .set({ messageId: posted.id, updatedAt: new Date() })
      .where(eq(paymentInitiations.id, initiation.id));
  }
  return {
    flags: EPHEMERAL,
    embeds: [
      makeEmbed(ctx, {
        title: "Payment initiation posted",
        description: `Posted the 3-step payment message in this channel for **${commitmentDisplayName(item.personLabel, 50)}**.`,
        color: COLOR_CANOPY,
      }),
    ],
  };
}

function parseCommitmentPickAction(parts: string[]): CommitmentQuickAction | null {
  const action = parts[2] ?? "";
  if (action === "panel") return { kind: "panel" };
  if (action === "pending") return { kind: "pending" };
  if (action === "paid") return { kind: "paid" };
  if (action === "review") return { kind: "review", needsReview: parts[3] === "1" };
  if (action === "status") {
    const status = parts[3];
    if (status === "APPROVED" || status === "PLANNED" || status === "CANCELLED") return { kind: "status", status };
  }
  return null;
}

async function applyCommitmentQuickAction(commitmentId: string, action: CommitmentQuickAction, ctx: ViewCtx): Promise<DiscordPayload> {
  if (action.kind === "panel") return commitmentPanelView(commitmentId, ctx);
  if (action.kind === "status") return setCommitmentStatus(commitmentId, action.status, ctx);
  if (action.kind === "review") return setCommitmentReview(commitmentId, action.needsReview, ctx);
  if (action.kind === "pending") {
    return createCommitmentPayment({
      commitmentId,
      status: "Pending",
      amount: action.amount,
      method: action.method,
    }, ctx);
  }
  return createCommitmentPayment({
    commitmentId,
    status: "Recorded",
    amount: action.amount,
    method: action.method,
    reference: action.reference,
  }, ctx);
}

function actionCanTarget(action: CommitmentQuickAction, row: DiscordCommitmentListRow): boolean {
  if (action.kind === "pending") return canMarkCommitmentPending(row.status, row.remaining);
  if (action.kind === "paid") return row.remaining > 0.005 && row.status !== "CANCELLED";
  return true;
}

async function commitmentActionPickerView(
  ctx: ViewCtx,
  action: CommitmentQuickAction,
  rows: DiscordCommitmentListRow[],
): Promise<DiscordPayload> {
  const visibleRows = rows.slice(0, 25);
  const more = rows.length > visibleRows.length ? ` Showing the first ${visibleRows.length}; narrow the search if needed.` : "";
  return {
    embeds: [
      makeEmbed(ctx, {
        title: commitmentActionLabel(action),
        description: `Pick the commitment to use.${more}`,
        color: COLOR_FOREST,
      }),
    ],
    components: [
      selectRow(stringSelect({
        id: commitmentActionSelectId(action),
        placeholder: "Pick a commitment...",
        options: commitmentSelectOptions(visibleRows),
      })),
      viewNavRow("commitments"),
    ],
  };
}

async function runCommitmentSearchAction(
  ctx: ViewCtx,
  search: string,
  action: CommitmentQuickAction,
): Promise<DiscordPayload> {
  const rows = sortCommitmentRows(await getDiscordCommitments({ search: search || undefined, limit: 250 }))
    .filter((row) => actionCanTarget(action, row));
  if (rows.length === 0) {
    return errorPayload(ctx, "No matching commitment", "No matching commitment is available for that action.", COLOR_GOLD);
  }
  if (search.trim() && rows.length === 1) return applyCommitmentQuickAction(rows[0].id, action, ctx);
  if ((action.kind === "pending" || action.kind === "paid") && rows.length > 1 && (action.amount || action.method || ("reference" in action && action.reference))) {
    return errorPayload(ctx, "Too many matches", "That search matched more than one commitment. Refine the search to one person or project before using amount, method, or reference.", COLOR_GOLD);
  }
  return commitmentActionPickerView(ctx, action, rows);
}

async function createProjectFromCommand(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const name = optionString(interaction, "name").trim();
  const studioSlug = (optionString(interaction, "studio").trim() || "gmg").toLowerCase();
  const budget = optionUsd(interaction, "budget");
  if (!name) return errorPayload(ctx, "Missing project name", "Give the new project a name.", COLOR_GOLD);

  const db = getDb();
  const [studio] = await db.select().from(studios).where(eq(studios.slug, studioSlug)).limit(1);
  if (!studio) {
    return errorPayload(ctx, "Studio not found", `I could not find studio slug \`${studioSlug}\`.`, COLOR_GOLD);
  }

  const [project] = await db
    .insert(projects)
    .values({
      owningStudioId: studio.id,
      name,
      status: "Active",
      projectBudgetAmount: budget != null ? budget.toFixed(2) : null,
    })
    .returning({ id: projects.id });

  revalidatePath("/admin");
  revalidatePath("/admin/projects");

  return {
    embeds: [
      makeEmbed(ctx, {
        title: "Project created",
        description: `${clip(name, 80)} is ready for commitments.`,
        color: COLOR_CANOPY,
        fields: [
          { name: "Studio", value: studio.name, inline: true },
          { name: "Budget", value: budget != null ? fmtCompactUsd(budget) : "_Not set_", inline: true },
        ],
        ...thumbnail(ctx, ASSET_LOGO),
      }),
    ],
    components: [
      row(
        button({ id: `v:project:${project.id}`, label: "Open project", style: BTN_PRIMARY }),
        button({ id: "v:projects:0", label: "Project list", style: BTN_SECONDARY }),
      ),
    ],
  };
}

async function renderView(viewId: string, ctx: ViewCtx): Promise<DiscordPayload> {
  if (viewId === "panel") return await panelView(ctx);
  if (viewId === "studios") return studiosView(ctx);
  if (viewId === "gmg") return gmgView(ctx);
  if (viewId === "pressure") return pressureView(ctx);
  if (viewId === "review") return reviewView(ctx);
  if (viewId === "resources") return resourcesView(ctx);
  if (viewId === "pending") return pendingPaymentsView(ctx);
  if (viewId.startsWith("projects:")) return projectsPickerView(Number(viewId.split(":")[1] ?? "0"), ctx);
  if (viewId.startsWith("budget:")) return budgetListView(Number(viewId.split(":")[1] ?? "0"), ctx);
  if (viewId.startsWith("commitments:")) {
    const raw = viewId.split(":")[1] ?? "";
    if (/^\d+$/.test(raw)) {
      return commitmentsView(ctx, { state: { page: Number(raw) } });
    }
    return commitmentsView(ctx, { sessionKey: raw });
  }
  if (viewId.startsWith("project:")) return projectPanelView(viewId.slice("project:".length), ctx);
  if (viewId.startsWith("commitment:")) return commitmentPanelView(viewId.slice("commitment:".length), ctx);
  if (viewId.startsWith("due:")) return dueView(Number(viewId.split(":")[1] ?? "7"), ctx);
  if (viewId.startsWith("studio:")) {
    const parts = viewId.split(":");
    const slug = parts[1] ?? "";
    if (parts[2] === "detail") return studioDetailView(slug, ctx);
    return studioView(slug, ctx);
  }
  return panelView(ctx);
}

/* ---------- autosync helpers ---------- */

type AutosyncMatch = {
  projectId: string;
  projectName: string;
  channelId: string | null;
  channelName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  score: number;
  status: "pending" | "confirmed" | "skipped";
};

function channelMatchScore(projectName: string, channelName: string, categoryName: string | null): number {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, " ").trim().split(/\s+/).filter((w) => w.length > 1);
  const pWords = norm(projectName);
  const cWords = norm(channelName);
  const catWords = categoryName ? norm(categoryName) : [];
  const pStr = pWords.join("");
  const cStr = cWords.join("");
  const catStr = catWords.join("");
  if (cStr === pStr || catStr === pStr) return 10;
  if (cStr.includes(pStr) || catStr.includes(pStr)) return 7;
  let score = 0;
  for (const w of pWords) {
    if (cWords.includes(w)) score += 3;
    else if (catWords.includes(w)) score += 2;
    else if (w.length > 3 && [...cWords, ...catWords].some((cw) => cw.startsWith(w) || w.startsWith(cw))) score += 1;
  }
  return score;
}

function buildAutosyncEmbed(ctx: ViewCtx, matches: AutosyncMatch[], index: number, sessionKey: string): DiscordPayload {
  if (index >= matches.length) {
    const confirmed = matches.filter((m) => m.status === "confirmed").length;
    const skipped = matches.filter((m) => m.status === "skipped").length;
    return {
      embeds: [makeEmbed(ctx, {
        title: "✅  Autosync complete",
        description: `${confirmed} link${confirmed === 1 ? "" : "s"} created · ${skipped} skipped. Restart the worker to scan the newly linked channels.`,
        color: confirmed > 0 ? COLOR_CANOPY : COLOR_GOLD,
      })],
    };
  }
  const match = matches[index];
  const remaining = matches.length - index;
  const confidence = match.score >= 7 ? "High" : match.score >= 3 ? "Medium" : "Low";
  const confColor = match.score >= 7 ? COLOR_CANOPY : match.score >= 3 ? COLOR_GOLD : COLOR_DANGER;
  const hasMapping = !!(match.channelId || match.categoryId);
  return {
    embeds: [makeEmbed(ctx, {
      title: `🔗  Autosync · ${index + 1} of ${matches.length}`,
      description: `Link **${match.projectName}** to Discord?`,
      color: confColor,
      fields: [
        { name: "Channel", value: match.channelId ? `<#${match.channelId}>` : "_No match_", inline: true },
        { name: "Category", value: match.categoryName ?? "_None_", inline: true },
        { name: "Confidence", value: confidence, inline: true },
        ...(remaining > 1 ? [{ name: "Remaining", value: `${remaining - 1} after this`, inline: true }] : []),
      ],
      ...thumbnail(ctx, ASSET_FOREST_MARK),
    })],
    components: [row(
      ...(hasMapping ? [button({ id: `autosync:c:${sessionKey}`, label: "Confirm", style: BTN_SUCCESS, emoji: "✅" })] : []),
      button({ id: `autosync:s:${sessionKey}`, label: "Skip", style: BTN_SECONDARY, emoji: "⏭️" }),
      button({ id: `autosync:done:${sessionKey}`, label: "Done", style: BTN_SECONDARY, emoji: "🛑" }),
    )],
  };
}

/* ---------- slash command dispatcher (runs after deferred ack) ---------- */

async function handleSlashCommand(
  interaction: DiscordInteraction,
  ctx: ViewCtx,
  dependencies = { getDiscordCommitments },
): Promise<DiscordPayload> {
  const name = interaction.data?.name ?? "";

  if (isOnboardingCommandName(name)) {
    return handleOnboardingCommand(name, interaction as unknown as RawInteraction) as unknown as DiscordPayload;
  }

  if (name === "ops") return handleOpsCommand(interaction, ctx);
  if (name === "projects" || name === "view" || name === "fg_admin") return await projectsPickerView(0, ctx);
  if (name === "budget") return await budgetListView(0, ctx);
  if (name === "commitments") return commitmentsView(ctx);
  if (name === "commitment") {
    const search = optionString(interaction, "search").trim();
    return runCommitmentSearchAction(ctx, search, { kind: "panel" });
  }
  if (name === "pending") {
    const search = optionString(interaction, "search").trim();
    if (!search) {
      await syncPendingPaymentsBoard();
      return await pendingPaymentsView(ctx);
    }
    return runCommitmentSearchAction(ctx, search, {
      kind: "pending",
      amount: optionUsd(interaction, "amount"),
      method: optionString(interaction, "method"),
    });
  }
  if (name === "paid") {
    const search = optionString(interaction, "search").trim();
    return runCommitmentSearchAction(ctx, search, {
      kind: "paid",
      amount: optionUsd(interaction, "amount"),
      method: optionString(interaction, "method"),
      reference: optionString(interaction, "reference"),
    });
  }
  if (name === "initiate") {
    if (!isManagerOrOwner(interaction as unknown as RawInteraction)) {
      return errorPayload(ctx, "Not allowed", "Only project managers, program managers, or owners can start payment initiations.", COLOR_GOLD);
    }
    const search = optionString(interaction, "search").trim();
    if (!ctx.channelId) {
      return errorPayload(ctx, "Missing channel", "Run `/initiate` in the channel where you want the payment message posted.", COLOR_GOLD);
    }
    const rows = sortCommitmentRows(await dependencies.getDiscordCommitments({ search: search || undefined, limit: 250 }))
      .filter((row) => row.remaining > 0.005 && row.status !== "PAID" && row.status !== "CANCELLED");
    if (rows.length === 0) {
      return errorPayload(ctx, "No matching commitment", "No matching open commitment is available to initiate.", COLOR_GOLD);
    }
    return {
      flags: EPHEMERAL,
      embeds: [
        makeEmbed(ctx, {
          title: "Initiate payment",
          description: "Pick the commitment you want to initiate payment for.",
          color: COLOR_FOREST,
        }),
      ],
      components: [
        selectRow(stringSelect({
          id: "initiate:select",
          placeholder: "Pick a commitment...",
          options: commitmentSelectOptions(rows),
        })),
        viewNavRow("commitments"),
      ],
    };
  }
  if (name === "project") return createProjectFromCommand(interaction, ctx);
  if (name === "resources" || name === "fg_resources") return resourcesView(ctx);
  if (name === "reviews" || name === "fg_agreements_review") return reviewView(ctx);
  if (name === "fg_studio") {
    const slug = optionString(interaction, "slug").trim().toLowerCase();
    if (!slug) return studiosView(ctx);
    return studioView(slug, ctx);
  }
  if (name === "fg_budget_gmg") return gmgView(ctx);
  if (name === "fg_budget_due") return dueView(optionNumber(interaction, "days", 7), ctx);
  if (name === "fg_budget_pressure") return pressureView(ctx);

  if (name === "fg_commitment_add") {
    const opts = optionMap(interaction);
    const projectId = String(opts.project_id ?? "");
    const person = String(opts.person ?? "").trim();
    const amount = String(opts.amount ?? "");
    const due = String(opts.due_date ?? "").trim();
    if (!projectId || !person || !amount) {
      return errorPayload(ctx, "Missing details", "Please provide a project, person, and amount.", COLOR_GOLD);
    }
    const amountStr = parseUsdInput(amount);
    if (!amountStr) {
      return errorPayload(ctx, "Invalid amount", "Use a positive USD amount, like `1250` or `1,250.00`.", COLOR_GOLD);
    }
    const project = await getProjectById(projectId);
    const db = getDb();
    const publicCode = await nextCommitmentPublicCode();
    await db.insert(commitments).values({
      projectId,
      personLabel: person,
      amount: amountStr,
      dueDate: due.length > 0 ? due : null,
      status: "APPROVED",
      publicCode,
      agreementNeedsReview: true,
    });
    return {
      embeds: [
        makeEmbed(ctx, {
          ...author(ctx, "Commitment added", ASSET_GAMES_ICON),
          title: "✅  Commitment created",
          color: COLOR_CANOPY,
          description: `Saved to the budget · ${relTs(new Date())}`,
          fields: [
            {
              name: "Amount",
              value: heroNumber(fmtCompactUsd(Number(amountStr)), "committed", ANSI.BOLD_GREEN),
              inline: true,
            },
            { name: "Person / Slot", value: commitmentDisplayName(person, 24), inline: true },
            { name: "Project", value: project?.project.name ? clip(project.project.name, 30) : "_Unknown project_", inline: true },
            {
              name: "Due",
              value: due.length > 0 ? `${shortCalendar(due)}\n${relTs(due)}` : "_Not set_",
              inline: true,
            },
            { name: "Status", value: "APPROVED", inline: true },
          ],
          ...thumbnail(ctx, ASSET_LOGO),
        }),
      ],
      components: [
        row(
          button({ id: "v:panel", label: "Open admin panel", style: BTN_PRIMARY, emoji: "🌲" }),
          button({ id: "v:studios", label: "Studios", style: BTN_SECONDARY, emoji: "🏛️" }),
        ),
      ],
    };
  }

  if (name === "fg_payment_add") {
    const opts = optionMap(interaction);
    const code = String(opts.code ?? "").trim().toUpperCase();
    const amount = String(opts.amount ?? "");
    if (!code || !amount) {
      return errorPayload(ctx, "Missing details", "Please provide a payment line and amount.", COLOR_GOLD);
    }
    const amountStr = parseUsdInput(amount);
    if (!amountStr) {
      return errorPayload(ctx, "Invalid amount", "Use a positive USD amount, like `1250` or `1,250.00`.", COLOR_GOLD);
    }
    const db = getDb();
    const [c] = await db.select().from(commitments).where(eq(commitments.publicCode, code)).limit(1);
    if (!c) {
      return errorPayload(ctx, "Commitment not found", "That payment line could not be found.", COLOR_GOLD);
    }
    await saveDiscordPayment(c.id,{amount:amountStr,status:'Recorded',method:null,reference:null,notes:null},ctx);
    revalidatePath("/admin");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/commitments");
    revalidatePath(`/admin/projects/${c.projectId}`);
    void syncPendingPaymentsBoard();
    return {
      embeds: [
        makeEmbed(ctx, {
          ...author(ctx, "Payment recorded", ASSET_GAMES_ICON),
          title: "💰  Payment recorded",
          color: COLOR_CANOPY,
          description: `Payment saved · ${relTs(new Date())}`,
          fields: [
            {
              name: "Amount",
              value: heroNumber(formatNativeMoney(Number(amountStr), c.currency), "paid", ANSI.BOLD_GREEN),
              inline: true,
            },
            { name: "Payee / Slot", value: commitmentDisplayName(c.personLabel, 24), inline: true },
          ],
          ...thumbnail(ctx, ASSET_LOGO),
        }),
      ],
      components: [
        row(
          button({ id: "v:panel", label: "Open admin panel", style: BTN_PRIMARY, emoji: "🌲" }),
          button({ id: "v:gmg", label: "PartnerStudio Budget", style: BTN_SECONDARY, emoji: "🔥" }),
        ),
      ],
    };
  }

  return errorPayload(ctx, "Unknown command", "That command is not registered in the budget bot.", COLOR_GOLD);
}

function optionSubcommand(interaction: DiscordInteraction): { name: string; options: Record<string, string | number | undefined> } {
  const sub = interaction.data?.options?.[0] as DiscordCommandOption | undefined;
  const options = Array.isArray(sub?.options)
    ? Object.fromEntries(sub.options.map((option) => [option.name, option.value]))
    : {};
  return { name: sub?.name ?? "", options };
}

async function handleOpsCommand(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const sub = optionSubcommand(interaction);
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) {
    return errorPayload(ctx, "Ops setup missing", "`DISCORD_GUILD_ID` is required for ops commands.", COLOR_GOLD);
  }

  if (sub.name === "resync") {
    await sendPublicBotMessage({
      embeds: [
        makeEmbed(ctx, {
          title: "Ops resync requested",
          description:
            "An admin requested a local worker resync. Run `npm run discord:worker` locally; startup catch-up will reconcile guild state.",
          color: COLOR_AZURE,
        }),
      ],
      audit: {
        eventType: "ops_resync",
        action: "request_resync",
        actorDiscordUserId: ctx.userId,
        guildId,
        metadata: { scope: sub.options.scope ?? "all" },
      },
    });

    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Resync queued for local worker",
          description:
            "The worker is local-first, so start or restart `npm run discord:worker` to perform catch-up. I also logged this request to the development logs channel.",
          color: COLOR_AZURE,
        }),
      ],
    };
  }

  if (sub.name === "link_project") {
    const projectId = String(sub.options.project_id ?? "").trim();
    const channelId = String(sub.options.channel_id ?? "").replace(/[<#>]/g, "").trim() || null;
    const categoryId = String(sub.options.category_id ?? "").replace(/[<#>]/g, "").trim() || null;
    const accessRoleId = String(sub.options.access_role_id ?? "").replace(/[<@&>]/g, "").trim() || null;
    if (!projectId || (!channelId && !categoryId && !accessRoleId)) {
      return errorPayload(
        ctx,
        "Missing mapping details",
        "Provide a project id and at least one channel, category, or access role id.",
        COLOR_GOLD,
      );
    }

    const project = await getProjectById(projectId);
    if (!project) {
      return errorPayload(ctx, "Project not found", "That project id is not in the database.", COLOR_GOLD);
    }

    const db = getDb();
    if (ctx.userId) {
      await db
        .insert(discordUsers)
        .values({ id: ctx.userId, developerState: "unknown", lastSeenAt: new Date(), updatedAt: new Date() })
        .onConflictDoNothing();
    }
    if (channelId) {
      await db
        .insert(discordChannels)
        .values({
          id: channelId,
          guildId,
          name: channelId,
          channelType: "unknown",
          purpose: "project",
        })
        .onConflictDoNothing();
    }
    if (categoryId) {
      await db
        .insert(discordChannels)
        .values({
          id: categoryId,
          guildId,
          name: categoryId,
          channelType: "GuildCategory",
          purpose: "category",
        })
        .onConflictDoNothing();
    }
    if (accessRoleId) {
      await db
        .insert(discordRoles)
        .values({
          id: accessRoleId,
          guildId,
          name: accessRoleId,
          roleType: "project_access",
        })
        .onConflictDoNothing();
    }

    await db.insert(projectDiscordLinks).values({
      projectId,
      guildId,
      channelId,
      categoryId,
      accessRoleId,
      source: "slash_command",
      createdByDiscordUserId: ctx.userId,
      notes: "Created from /ops link_project",
    });

    await sendPublicBotMessage({
      embeds: [
        makeEmbed(ctx, {
          title: "Project Discord mapping created",
          description: `Mapped **${project.project.name}** for local worker reconciliation.`,
          color: COLOR_CANOPY,
          fields: [
            { name: "Project", value: project.project.name, inline: true },
            { name: "Channel", value: channelId ? `<#${channelId}>` : "_Not set_", inline: true },
            { name: "Category", value: categoryId ?? "_Not set_", inline: true },
            { name: "Access Role", value: accessRoleId ? `<@&${accessRoleId}>` : "_Not set_", inline: true },
          ],
        }),
      ],
      audit: {
        eventType: "ops_mapping",
        action: "create_project_discord_link",
        actorDiscordUserId: ctx.userId,
        targetType: "project",
        targetId: projectId,
        guildId,
        channelId,
        metadata: { categoryId, accessRoleId, source: "ops_command" },
      },
    });

    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Project mapping saved",
          description: `Saved the Discord mapping for **${project.project.name}**. The next worker startup/live sync will use it for activity and risk detection.`,
          color: COLOR_CANOPY,
        }),
      ],
    };
  }

  if (sub.name === "settings") {
    const db = getDb();
    const [setting] = await db
      .select()
      .from(discordBotSettings)
      .where(eq(discordBotSettings.key, "dev_log_channel_id"))
      .limit(1);
    return {
      embeds: [
        makeEmbed(ctx, {
          title: "Ops settings",
          description: "Public bot output is fail-closed to `DISCORD_DEV_LOG_CHANNEL_ID` during development.",
          color: COLOR_AZURE,
          fields: [
            {
              name: "Development Logs Channel",
              value: process.env.DISCORD_DEV_LOG_CHANNEL_ID
                ? `<#${process.env.DISCORD_DEV_LOG_CHANNEL_ID}>`
                : "_Missing; public output suppressed_",
              inline: true,
            },
            {
              name: "Persisted Setting",
              value: setting?.value ? `<#${setting.value}>` : "_Not set_",
              inline: true,
            },
          ],
        }),
      ],
    };
  }

  if (sub.name === "decisions" || sub.name === "blockers") {
    const isDecisions = sub.name === "decisions";
    const projectFilter = String(sub.options.project ?? "").trim();
    const days = Math.min(Math.max(Number(sub.options.days ?? (isDecisions ? 7 : 14)), 1), 30);
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const db = getDb();

    const whereConditions = [
      eq(projectActivityLog.eventType, "ai_ops_extraction"),
      gte(projectActivityLog.createdAt, cutoff),
      ...(projectFilter ? [ilike(projects.name, `%${projectFilter}%`)] : []),
    ];
    const rows = await db
      .select({ metadata: projectActivityLog.metadata, createdAt: projectActivityLog.createdAt, projectName: projects.name })
      .from(projectActivityLog)
      .innerJoin(projects, eq(projectActivityLog.projectId, projects.id))
      .where(and(...whereConditions))
      .orderBy(desc(projectActivityLog.createdAt))
      .limit(30);

    type ExtractionMeta = {
      channel?: string;
      extraction?: {
        decisions?: Array<{ summary: string; author?: string }>;
        blockers?: Array<{ description: string; affects?: string }>;
      };
    };

    type Item = { text: string; detail: string; project: string; channel: string };
    const items: Item[] = [];
    for (const row of rows) {
      const meta = row.metadata as ExtractionMeta;
      const list = isDecisions ? (meta?.extraction?.decisions ?? []) : (meta?.extraction?.blockers ?? []);
      for (const entry of list) {
        const text = isDecisions ? (entry as { summary: string }).summary : (entry as { description: string }).description;
        const detail = isDecisions ? ((entry as { author?: string }).author ?? "") : ((entry as { affects?: string }).affects ?? "");
        if (text) items.push({ text, detail, project: row.projectName, channel: meta.channel ?? "?" });
      }
    }

    if (items.length === 0) {
      return errorPayload(ctx, `No ${isDecisions ? "decisions" : "blockers"} found`,
        `Nothing extracted in the last ${days} day(s)${projectFilter ? ` for "${projectFilter}"` : ""}. Run the worker to extract new data.`, COLOR_AZURE);
    }

    const shown = items.slice(0, 10);
    const label = isDecisions ? "decisions" : "blockers";
    const tableRows = shown.map((d) => ({
      project: clip(d.project, 14),
      channel: clip(d.channel, 12),
      text: clip(d.text, 55),
    }));
    const tableBlock = ansiBlock(ansiTable(tableRows, [
      { key: "project", header: "Project", width: 14 },
      { key: "channel", header: "Channel", width: 12 },
      { key: "text", header: isDecisions ? "Decision" : "Blocker", width: 55 },
    ]));
    const more = items.length - shown.length;
    return {
      embeds: [makeEmbed(ctx, {
        title: `${isDecisions ? "🧭" : "🚧"}  ${isDecisions ? "Decisions" : "Blockers"} · last ${days}d`,
        description: `${items.length} ${label}${projectFilter ? ` · project "${projectFilter}"` : ""} · ${relTs(new Date())}`,
        color: isDecisions ? COLOR_AZURE : COLOR_DANGER,
        fields: [{ name: `Extracted ${isDecisions ? "Decisions" : "Blockers"}`, value: more > 0 ? `${tableBlock}\n…and ${more} more` : tableBlock }],
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      })],
    };
  }

  if (sub.name === "summary") {
    const db = getDb();
    const [summaryRow] = await db
      .select({ metadata: discordSyncState.metadata, updatedAt: discordSyncState.updatedAt })
      .from(discordSyncState)
      .where(and(eq(discordSyncState.key, `guild:${guildId}:ops_summary`), eq(discordSyncState.guildId, guildId)))
      .limit(1);

    if (!summaryRow) {
      return {
        content: "**No ops summary yet.** The worker generates this on startup by scanning all channels with Ollama. Restart the worker (`npm run discord:worker`) to generate one.",
        flags: EPHEMERAL,
      };
    }

    type SummaryMeta = { narrative?: string; generatedAt?: string; channelsScanned?: number; channelsWithData?: number };
    const meta = summaryRow.metadata as SummaryMeta | null;
    const narrative = meta?.narrative ?? "";
    const generatedAt = meta?.generatedAt ? new Date(meta.generatedAt) : summaryRow.updatedAt;
    const scanned = meta?.channelsScanned ?? 0;
    const withData = meta?.channelsWithData ?? 0;

    if (!narrative) {
      return {
        content: "**Ops summary is empty.** Restart the worker to regenerate.",
        flags: EPHEMERAL,
      };
    }

    const header = `**Ops Briefing** · generated ${relTs(generatedAt)} · ${withData}/${scanned} channels had ops data\n\n`;
    const fullText = header + narrative;

    // Split into chunks of ≤1900 chars at paragraph boundaries to fit Discord message limit
    const chunks: string[] = [];
    let remaining = fullText;
    while (remaining.length > 0) {
      if (remaining.length <= 1900) {
        chunks.push(remaining);
        break;
      }
      // Find last paragraph break before 1900
      const slice = remaining.slice(0, 1900);
      const lastBreak = slice.lastIndexOf("\n\n");
      const cutAt = lastBreak > 0 ? lastBreak + 2 : 1900;
      chunks.push(remaining.slice(0, cutAt));
      remaining = remaining.slice(cutAt);
    }

    // Return first chunk as content; additional chunks as follow-up embeds
    if (chunks.length === 1) {
      return { content: chunks[0] };
    }
    const embedChunks = chunks.slice(1, 10);
    if (chunks.length > 10 && embedChunks.length > 0) {
      embedChunks[embedChunks.length - 1] += `\n\n...truncated ${chunks.length - 10} more chunk(s).`;
    }
    return {
      content: chunks[0],
      embeds: embedChunks.map((chunk) => ({ description: chunk, color: COLOR_FOREST })),
    };
  }

  if (sub.name === "extract") {
    const db = getDb();
    const syncRows = await db
      .select({
        channelId: discordSyncState.channelId,
        lastSnowflake: discordSyncState.lastDiscordSnowflake,
        lastSync: discordSyncState.lastSuccessfulSyncAt,
        lastError: discordSyncState.lastError,
        metadata: discordSyncState.metadata,
      })
      .from(discordSyncState)
      .where(and(eq(discordSyncState.guildId, guildId), eq(discordSyncState.scope, "channel_messages")))
      .orderBy(desc(discordSyncState.updatedAt))
      .limit(15);

    if (syncRows.length === 0) {
      return errorPayload(ctx, "No extraction state", "The worker has not run catchup yet. Start it with `npm run discord:worker`.", COLOR_AZURE);
    }

    const tableRows = syncRows.map((r) => {
      const meta = r.metadata as { imported?: number } | null;
      return {
        channel: clip(r.channelId ?? "?", 20),
        msgs: String(meta?.imported ?? "?"),
        synced: r.lastSync ? relTs(r.lastSync) : r.lastError ? "ERROR" : "never",
      };
    });
    const tableBlock = ansiBlock(ansiTable(tableRows, [
      { key: "channel", header: "Channel ID", width: 20 },
      { key: "msgs", header: "Msgs", width: 5, align: "right" },
      { key: "synced", header: "Last Sync", width: 16 },
    ]));
    const errorCount = syncRows.filter((r) => r.lastError).length;

    return {
      embeds: [makeEmbed(ctx, {
        title: "🔄  Channel Sync State",
        description: `Last catchup per channel · ${relTs(new Date())}`,
        color: errorCount > 0 ? COLOR_DANGER : COLOR_AZURE,
        fields: [
          { name: "Channels", value: heroNumber(String(syncRows.length), "tracked", ANSI.BOLD_CYAN), inline: true },
          { name: "Errors", value: heroNumber(String(errorCount), errorCount > 0 ? "failed" : "all ok", errorCount > 0 ? ANSI.BOLD_RED : ANSI.BOLD_GREEN), inline: true },
          { name: "State", value: tableBlock },
        ],
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      })],
    };
  }

  if (sub.name === "threads") {
    const db = getDb();
    const [startupRow] = await db
      .select({ metadata: discordSyncState.metadata, lastSync: discordSyncState.lastSuccessfulSyncAt })
      .from(discordSyncState)
      .where(eq(discordSyncState.key, `guild:${guildId}:startup`))
      .limit(1);

    const meta = startupRow?.metadata as { threads?: number; channels?: number; messages?: number; warnings?: string[] } | null;
    return {
      embeds: [makeEmbed(ctx, {
        title: "🧵  Thread Status",
        description: `From last worker startup${startupRow?.lastSync ? ` · ${relTs(startupRow.lastSync)}` : " · worker has not run"} · restart with \`npm run discord:worker\` to rejoin`,
        color: COLOR_AZURE,
        fields: [
          { name: "Threads Joined", value: heroNumber(String(meta?.threads ?? "?"), "on last startup", ANSI.BOLD_CYAN), inline: true },
          { name: "Channels Synced", value: heroNumber(String(meta?.channels ?? "?"), "guild channels", ANSI.BOLD_GREEN), inline: true },
          { name: "Messages Imported", value: heroNumber(String(meta?.messages ?? "?"), "on last startup", ANSI.BOLD_YELLOW), inline: true },
        ],
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      })],
    };
  }

  if (sub.name === "autosync") {
    const db = getDb();

    // Projects without any Discord links
    const linkedRows = await db
      .selectDistinct({ pid: projectDiscordLinks.projectId })
      .from(projectDiscordLinks)
      .where(eq(projectDiscordLinks.guildId, guildId));
    const linkedIds = linkedRows.map((r) => r.pid);

    const unlinkedProjects = await db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(linkedIds.length > 0 ? notInArray(projects.id, linkedIds) : undefined);

    if (unlinkedProjects.length === 0) {
      return { embeds: [makeEmbed(ctx, {
        title: "✅  All projects linked",
        description: "Every project already has at least one Discord channel mapping.",
        color: COLOR_CANOPY,
        ...thumbnail(ctx, ASSET_FOREST_MARK),
      })] };
    }

    // All non-archived channels in this guild
    const channelRows = await db
      .select({ id: discordChannels.id, name: discordChannels.name, channelType: discordChannels.channelType, parentName: discordChannels.parentName })
      .from(discordChannels)
      .where(and(eq(discordChannels.guildId, guildId), eq(discordChannels.isArchived, false)));

    const categories = channelRows.filter((c) => c.channelType === "GuildCategory");
    const textChannels = channelRows.filter((c) => c.channelType === "GuildText" || c.channelType === "GuildForum" || c.channelType === "GuildPublicThread");

    // Score and build matches
    const matches: AutosyncMatch[] = unlinkedProjects.map((proj) => {
      let bestCat = categories[0] ?? null;
      let bestCatScore = 0;
      for (const cat of categories) {
        const s = channelMatchScore(proj.name, cat.name, null);
        if (s > bestCatScore) { bestCatScore = s; bestCat = cat; }
      }
      let bestChan = textChannels[0] ?? null;
      let bestChanScore = 0;
      for (const ch of textChannels) {
        const s = channelMatchScore(proj.name, ch.name, ch.parentName);
        if (s > bestChanScore) { bestChanScore = s; bestChan = ch; }
      }
      const score = Math.max(bestCatScore, bestChanScore);
      return {
        projectId: proj.id,
        projectName: proj.name,
        channelId: bestChan && bestChanScore >= 2 ? bestChan.id : null,
        channelName: bestChan && bestChanScore >= 2 ? bestChan.name : null,
        categoryId: bestCat && bestCatScore >= 2 ? bestCat.id : null,
        categoryName: bestCat && bestCatScore >= 2 ? bestCat.name : null,
        score,
        status: "pending" as const,
      };
    }).sort((a, b) => b.score - a.score);

    const sessionKey = Date.now().toString(36);
    await db
      .insert(discordSyncState)
      .values({ key: `autosync:session:${sessionKey}`, guildId, scope: "autosync_session", metadata: { matches, currentIndex: 0 } as Record<string, unknown>, updatedAt: new Date() })
      .onConflictDoUpdate({ target: discordSyncState.key, set: { metadata: { matches, currentIndex: 0 } as Record<string, unknown>, updatedAt: new Date() } });

    return buildAutosyncEmbed(ctx, matches, 0, sessionKey);
  }

  return errorPayload(ctx, "Unknown ops command", "Available: `link_project`, `resync`, `settings`, `decisions`, `blockers`, `summary`, `extract`, `threads`, `autosync`.", COLOR_GOLD);
}

function parseDueDateInput(value: string): { value: string | null; error?: string } {
  const trimmed = value.trim();
  if (trimmed.length === 0) return { value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { value: null, error: "Use `YYYY-MM-DD` for the due date, or leave it blank." };
  }
  const date = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== trimmed) {
    return { value: null, error: "That due date is not a valid calendar date." };
  }
  return { value: trimmed };
}

function parseDiscordCommitmentStatus(value: string): "APPROVED" | "PLANNED" | "CANCELLED" | null {
  const normalized = value.trim().toUpperCase().replace("CANCELED", "CANCELLED");
  if (normalized === "APPROVED" || normalized === "PLANNED" || normalized === "CANCELLED") return normalized;
  return null;
}

async function handleModalSubmit(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const id = interaction.data?.custom_id ?? "";
  if (id.startsWith(MODAL_PAY_PREFIX)) return handlePayModal(interaction, ctx);
  if (id.startsWith(MODAL_HIRE_PREFIX)) return handleHireModal(interaction, ctx);
  if (id.startsWith(MODAL_PROJECT_ADD_PREFIX)) return handleProjectAddModal(interaction, ctx);
  if (id.startsWith(MODAL_PROJECT_EDIT_PREFIX)) return handleProjectEditModal(interaction, ctx);
  if (id.startsWith(MODAL_COMMITMENTS_SEARCH_PREFIX)) return handleCommitmentsSearchModal(interaction, ctx);
  if (id.startsWith(MODAL_INITIATE_DETAILS_PREFIX)) return handlePaymentInitiationDetailsModal(interaction, ctx);
  return errorPayload(ctx, "Unknown form", "That modal is not recognized by the budget bot.", COLOR_GOLD);
}

async function maybeNotifyOwnerAboutInitiation(initiationId: string): Promise<void> {
  const initiation = await getPaymentInitiationById(initiationId);
  if (!initiation || !paymentInitiationReadyForOwner(initiation) || initiation.ownerNotifiedAt) return;
  const item = await findDiscordCommitment(initiation.commitmentId);
  if (!item) return;
  const db = getDb();

  await discordBotWrite(`/channels/${initiation.channelId}/messages`, "POST", {
    content: `<@&${OWNER_MENTION_ROLE_ID}> payment is ready for **${commitmentDisplayName(item.personLabel, 60)}** on **${clip(item.projectName, 60)}**. An owner can send or verify it, then mark payment complete above.`,
    allowed_mentions: { roles: [OWNER_MENTION_ROLE_ID], parse: [] },
  });

  await db
    .update(paymentInitiations)
    .set({ ownerNotifiedAt: new Date(), status: "awaiting_owner_completion", updatedAt: new Date() })
    .where(eq(paymentInitiations.id, initiationId));
}

async function handlePaymentInitiationDetailsModal(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const customPayload = (interaction.data?.custom_id ?? "").slice(MODAL_INITIATE_DETAILS_PREFIX.length).trim();
  const [initiationId, methodRaw] = customPayload.split(":");
  const initiation = await getPaymentInitiationById(initiationId);
  if (!initiation) return errorPayload(ctx, "Initiation not found", "That payment initiation no longer exists.", COLOR_GOLD);
  const commitment = await findDiscordCommitment(initiation.commitmentId);
  if (!commitment) return errorPayload(ctx, "Commitment not found", "That payment commitment no longer exists.", COLOR_GOLD);
  if (ctx.userId !== initiation.hireDiscordUserId) {
    return errorPayload(ctx, "Not your button", "Only the hire on this commitment can enter payment details.", COLOR_GOLD);
  }

  const values = modalValues(interaction);
  const chosenMethod = parsePaymentInitiationMethod(methodRaw ?? "");
  if (!chosenMethod) {
    return errorPayload(ctx, "Unsupported method", "Choose PayPal, Wise, crypto via Solana, or Other.", COLOR_GOLD);
  }
  if (chosenMethod === "robux" && !isRobuxCurrency(commitment.currency)) {
    return errorPayload(ctx, "Robux unavailable", "Robux via Roblox Group is only available for Robux commitments.", COLOR_GOLD);
  }
  const preferredMethod = (values.method ?? "").trim() || paymentInitiationMethodLabel(chosenMethod);
  const paymentTarget = (values.payment_target ?? "").trim();
  const note = (values.note ?? "").trim();
  if (!preferredMethod || !paymentTarget) {
    return errorPayload(ctx, "Missing details", "Include both the preferred method and the exact account or wallet information needed to send payment.", COLOR_GOLD);
  }
  const details = [
    `Method: ${preferredMethod}`,
    `Details: ${paymentTarget}`,
    ...(note ? [`Note: ${note}`] : []),
  ].join("\n");

  const db = getDb();
  await db
    .update(paymentInitiations)
    .set({
      hirePaymentDetails: details,
      hireProvidedAt: new Date(),
      status: initiation.ownerApprovedAt ? "awaiting_owner_completion" : "awaiting_owner",
      updatedAt: new Date(),
    })
    .where(eq(paymentInitiations.id, initiationId));

  await maybeNotifyOwnerAboutInitiation(initiationId);

  const updated = await getPaymentInitiationById(initiationId);
  const item = updated ? await findDiscordCommitment(updated.commitmentId) : null;
  if (updated && item && updated.messageId) {
    const message = buildPaymentInitiationMessage(ctx, item, updated);
    await discordBotWrite(`/channels/${updated.channelId}/messages/${updated.messageId}`, "PATCH", {
      content: "Live payment status",
      embeds: message.embeds,
      components: message.components,
      allowed_mentions: { parse: [] },
    });
  }
  if (!updated || !item) {
    return errorPayload(ctx, "Initiation updated", "Payment details were saved, but I couldn't re-render the message state.", COLOR_GOLD);
  }
  return {
    flags: EPHEMERAL,
    embeds: [
      makeEmbed(ctx, {
        title: "Payment details saved",
        description: "Your payment details were saved. The message in the channel has been updated.",
        color: COLOR_CANOPY,
      }),
    ],
  };
}

async function handleProjectAddModal(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const projectId = (interaction.data?.custom_id ?? "").slice(MODAL_PROJECT_ADD_PREFIX.length).trim();
  if (!projectId) return errorPayload(ctx, "Missing project", "That form lost its project id. Open `/view` and try again.", COLOR_GOLD);

  const project = await getProjectById(projectId);
  if (!project) return errorPayload(ctx, "Project not found", "That project could not be found.", COLOR_GOLD);

  const values = modalValues(interaction);
  const person = (values.person ?? "").trim();
  const amount = parseUsdAmount(values.amount ?? "");
  const due = parseDueDateInput(values.due_date ?? "");
  const notes = (values.notes ?? "").trim();

  if (!person) return errorPayload(ctx, "Missing person", "Provide a person or slot label.", COLOR_GOLD);
  if (amount == null) return errorPayload(ctx, "Invalid amount", "Enter a positive USD amount like `1250` or `1,250.00`.", COLOR_GOLD);
  if (due.error) return errorPayload(ctx, "Invalid due date", due.error, COLOR_GOLD);

  const db = getDb();
  const publicCode = await nextCommitmentPublicCode();
  await db.insert(commitments).values({
    projectId,
    personLabel: person,
    amount: amount.toFixed(2),
    currency: "USD",
    dueDate: due.value,
    status: "APPROVED",
    publicCode,
    agreementNeedsReview: true,
    notes: notes.length > 0 ? notes : null,
  });

  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath(`/admin/projects/${projectId}`);

  const panel = await projectPanelView(projectId, ctx);
  return {
    ...panel,
    content: `Added commitment ${publicCode} to ${project.project.name}.`,
  };
}

async function handleProjectEditModal(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const modalParts = (interaction.data?.custom_id ?? "").slice(MODAL_PROJECT_EDIT_PREFIX.length).split(":");
  const commitmentId = (modalParts[0] ?? "").trim();
  const source = modalParts[1] === "review" ? "review" : undefined;
  if (!commitmentId) return errorPayload(ctx, "Missing commitment", "That form lost its commitment id. Open `/view` and try again.", COLOR_GOLD);

  const db = getDb();
  const [existing] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!existing) return errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD);

  const values = modalValues(interaction);
  const person = (values.person ?? "").trim();
  const amount = parseUsdAmount(values.amount ?? "");
  const due = parseDueDateInput(values.due_date ?? "");
  const status = parseDiscordCommitmentStatus(values.status ?? existing.status);
  const notes = (values.notes ?? "").trim();

  if (!person) return errorPayload(ctx, "Missing person", "Provide a person or slot label.", COLOR_GOLD);
  if (amount == null) return errorPayload(ctx, "Invalid amount", `Enter a positive amount in ${existing.currency}.`, COLOR_GOLD);
  if (due.error) return errorPayload(ctx, "Invalid due date", due.error, COLOR_GOLD);
  if (!status) return errorPayload(ctx, "Invalid status", "Use APPROVED, PLANNED, or CANCELLED. Use `/pay` to mark a line paid through payments.", COLOR_GOLD);

  await db
    .update(commitments)
    .set({
      personLabel: person,
      amount: amount.toFixed(2),
      dueDate: due.value,
      status,
      notes: notes.length > 0 ? notes : null,
      updatedAt: new Date(),
    })
    .where(eq(commitments.id, commitmentId));
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);

  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
  revalidatePath(`/admin/projects/${existing.projectId}`);

  const panel = source === "review"
    ? await commitmentPanelView(commitmentId, ctx, { source: "review" })
    : await projectPanelView(existing.projectId, ctx);
  return {
    ...panel,
    content: "Updated commitment.",
  };
}

async function handleCommitmentsSearchModal(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const sessionKey = (interaction.data?.custom_id ?? "").slice(MODAL_COMMITMENTS_SEARCH_PREFIX.length).trim();
  const existing = normalizeCommitmentsPanelState(await loadCommitmentsPanelState(sessionKey));
  const values = modalValues(interaction);
  return commitmentsView(ctx, {
    sessionKey,
    state: {
      ...existing,
      page: 0,
      search: (values.search ?? "").trim(),
    },
  });
}

async function handlePayModal(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const customId = interaction.data?.custom_id ?? "";
  const rest = customId.slice(MODAL_PAY_PREFIX.length).split(":");
  const rawCode = (rest[0] ?? "").trim();
  const code = rawCode.toUpperCase();
  const method = rest.slice(1).join(":");

  if (!code) {
    return wizardErrorPayload(ctx, "pay", "Missing commitment", "We couldn't find the commitment in this wizard. Start over to retry.");
  }

  const values = modalValues(interaction);
  const reference = (values.reference ?? "").trim();
  const notes = (values.notes ?? "").trim();
  const isManualMethod = method === PAY_METHOD_MANUAL;
  const manualMethodInput = (values.method ?? "").trim();
  const finalMethod = isManualMethod ? manualMethodInput : method;

  const commitment = await loadCommitmentByPublicCodeOrId(rawCode);
  if (!commitment) {
    return wizardErrorPayload(ctx, "pay", "Commitment not found", "That payment line could not be found.");
  }


  const currency = commitment.currency ?? "USD";
  const isRobux = isRobuxCurrency(currency);
  let storedAmountNative: number | null = null;
  let nativeRobuxAmount: number | null = null;
  if (isRobux) {
    const robux = parseRobuxAmount(values.amount ?? "");
    if (robux == null) {
      return wizardErrorPayload(ctx, "pay", "Invalid amount", "Enter a positive Robux amount like `25000`.");
    }
    storedAmountNative = robux;
    nativeRobuxAmount = robux;
  } else {
    const usd = parseUsdAmount(values.amount ?? "");
    if (usd == null) {
      return wizardErrorPayload(ctx, "pay", "Invalid amount", "Enter a positive USD amount like `1250` or `1,250.00`.");
    }
    storedAmountNative = usd;
  }

  await saveDiscordPayment(commitment.id,{amount:storedAmountNative.toFixed(2),status:'Recorded',method:finalMethod||null,reference:reference||null,notes:notes||null},ctx);
  revalidatePath("/admin");
  revalidatePath("/admin/payments");
  revalidatePath("/admin/commitments");
  revalidatePath(`/admin/projects/${commitment.projectId}`);

  const proj = await getProjectById(commitment.projectId);
  const studioName = proj?.studio?.name ?? "_Unknown studio_";
  const projectName = proj?.project?.name ?? "_Unknown project_";

  const identity = announcementIdentity(commitment.personLabel);
  const announcementAmountText =
    isRobux && nativeRobuxAmount != null
      ? formatAnnouncementAmount(nativeRobuxAmount, "ROBUX")
      : formatAnnouncementAmount(storedAmountNative, "USD");
  void sendPublicBotMessage({
    embeds: [
      buildPayAnnouncementEmbed({
        ctx,
        name: identity.name,
        role: identity.role,
        amountText: announcementAmountText,
        projectName: proj?.project?.name ?? "an unknown project",
      }),
    ],
    audit: {
      eventType: "budget_payment",
      action: "announce_payment",
      actorDiscordUserId: ctx.userId,
      targetType: "commitment",
      targetId: commitment.id,
      metadata: {
        projectId: commitment.projectId,
        amountText: announcementAmountText,
        currency,
        source: "discord_pay_wizard",
      },
    },
  });

  const amountField =
    isRobux && nativeRobuxAmount != null
      ? heroNumber(fmtRobux(nativeRobuxAmount), `≈ ${formatUsd(amountToUsd(storedAmountNative, currency, await getRobuxToUsdRate()))} USD`, ANSI.BOLD_GREEN)
      : heroNumber(fmtCompactUsd(storedAmountNative), "paid", ANSI.BOLD_GREEN);

  return {
    embeds: [
      makeEmbed(ctx, {
        ...author(ctx, "Payment recorded", ASSET_GAMES_ICON),
        title: "💰  Payment recorded",
        color: COLOR_CANOPY,
        description: `Payment saved from /pay · ${relTs(new Date())}`,
        fields: [
          { name: "Amount", value: amountField, inline: true },
          { name: "Payee / Slot", value: commitmentDisplayName(commitment.personLabel, 24), inline: true },
          {
            name: "Method",
            value: finalMethod.length > 0 ? clip(finalMethod, 40) : "_Not set_",
            inline: true,
          },
          { name: "Studio", value: clip(studioName, 30), inline: true },
          { name: "Project", value: clip(projectName, 30), inline: true },
          {
            name: "Reference",
            value: reference.length > 0 ? clip(reference, 40) : "_Not set_",
            inline: true,
          },
          { name: "Currency", value: isRobux ? "ROBUX" : "USD", inline: true },
          { name: "Status", value: "Recorded", inline: true },
        ],
        ...thumbnail(ctx, ASSET_LOGO),
      }),
    ],
    components: [
      row(
        button({ id: "v:panel", label: "Open admin panel", style: BTN_PRIMARY, emoji: "🌲" }),
        button({ id: "pay:restart", label: "Record another", style: BTN_SECONDARY, emoji: "💰" }),
      ),
    ],
  };
}

async function handleHireModal(interaction: DiscordInteraction, ctx: ViewCtx): Promise<DiscordPayload> {
  const customId = interaction.data?.custom_id ?? "";
  const parsed = parseHireModalCustomId(customId);

  if (!parsed.projectId) {
    return wizardErrorPayload(ctx, "hire", "Missing project", "We lost track of the project. Start over to retry.");
  }
  if (!parsed.currency || !parsed.commitmentType || !parsed.reviewDefault) {
    return wizardErrorPayload(ctx, "hire", "Invalid currency", "Currency must be USD or Robux.");
  }
  const { projectId, currency, openRoleId, commitmentType, reviewDefault } = parsed;

  const values = modalValues(interaction);
  const due = parseDueDateInput(values.due_date ?? "");
  const notes = (values.notes ?? "").trim();
  let personLabel = "";

  if (commitmentType === "person_hire") {
    const person = (values.person ?? "").trim();
    const position = (values.position ?? "").trim();
    if (!person) {
      return wizardErrorPayload(ctx, "hire", "Missing person", "Provide the person's name.");
    }
    if (!position) {
      return wizardErrorPayload(ctx, "hire", "Missing position", "Provide the position or role for this commitment.");
    }
    personLabel = composeDiscordCommitmentLabel({ type: "person_hire", person, position });
  } else {
    const budgetItemName = (values.budget_item ?? "").trim();
    if (!budgetItemName) {
      return wizardErrorPayload(ctx, "hire", "Missing budget item", "Provide the budget item name for this commitment.");
    }
    personLabel = composeDiscordCommitmentLabel({ type: "budget_item", budgetItemName });
  }
  if (due.error) {
    return wizardErrorPayload(ctx, "hire", "Invalid due date", "Use `YYYY-MM-DD` for the required due date.");
  }
  if (!due.value) {
    return wizardErrorPayload(ctx, "hire", "Due date required", "Enter a due date as `YYYY-MM-DD`.");
  }

  const project = await getProjectById(projectId);
  if (!project) {
    return wizardErrorPayload(ctx, "hire", "Project not found", "That project could not be found.");
  }

  const isRobux = isRobuxCurrency(currency);
  let storedAmountNative: number;
  let nativeRobuxAmount: number | null = null;
  if (isRobux) {
    const robux = parseRobuxAmount(values.amount ?? "");
    if (robux == null) {
      return wizardErrorPayload(ctx, "hire", "Invalid amount", "Enter a positive Robux amount like `25000`.");
    }
    storedAmountNative = robux;
    nativeRobuxAmount = robux;
  } else {
    const usd = parseUsdAmount(values.amount ?? "");
    if (usd == null) {
      return wizardErrorPayload(ctx, "hire", "Invalid amount", "Enter a positive USD amount like `1250` or `1,250.00`.");
    }
    storedAmountNative = usd;
  }

  const db = getDb();
  const publicCode = await nextCommitmentPublicCode();
  const [created] = await db.insert(commitments).values({
    projectId,
    personLabel,
    amount: storedAmountNative.toFixed(2),
    currency,
    dueDate: due.value,
    status: "APPROVED",
    publicCode,
    agreementNeedsReview: hireReviewNeedsReview(reviewDefault),
    notes: notes.length > 0 ? notes : null,
  }).returning({ id: commitments.id });

  if (openRoleId) {
    await db
      .update(openRoles)
      .set({ status: "Filled", filledByCommitmentId: created.id, updatedAt: new Date() })
      .where(eq(openRoles.id, openRoleId));
  }
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath(`/admin/projects/${projectId}`);

  const studioName = project.studio?.name ?? "_Unknown studio_";

  const identity = announcementIdentity(personLabel);
  const announcementAmountText =
    isRobux && nativeRobuxAmount != null
      ? formatAnnouncementAmount(nativeRobuxAmount, "ROBUX")
      : formatAnnouncementAmount(storedAmountNative, "USD");
  void sendPublicBotMessage({
    embeds: [
      buildHireAnnouncementEmbed({
        ctx,
        name: identity.name,
        role: identity.role,
        amountText: announcementAmountText,
        projectName: project.project.name,
      }),
    ],
    audit: {
      eventType: "budget_commitment",
      action: "announce_hire",
      actorDiscordUserId: ctx.userId,
      targetType: "project",
      targetId: projectId,
      metadata: {
        amountText: announcementAmountText,
        currency,
        source: "discord_hire_wizard",
      },
    },
  });

  const amountField =
    isRobux && nativeRobuxAmount != null
      ? heroNumber(fmtRobux(nativeRobuxAmount), `≈ ${formatUsd(amountToUsd(storedAmountNative, currency, await getRobuxToUsdRate()))} USD`, ANSI.BOLD_GREEN)
      : heroNumber(fmtCompactUsd(storedAmountNative), "committed", ANSI.BOLD_GREEN);

  return {
    embeds: [
      makeEmbed(ctx, {
        ...author(ctx, "Commitment added", ASSET_GAMES_ICON),
        title: "✅  Commitment created",
        color: COLOR_CANOPY,
        description: `Created from /hire · ${relTs(new Date())}`,
        fields: [
          { name: "Amount", value: amountField, inline: true },
          { name: "Commitment", value: commitmentDisplayName(personLabel, 24), inline: true },
          { name: "Studio", value: clip(studioName, 30), inline: true },
          { name: "Project", value: clip(project.project.name, 30), inline: true },
          { name: "Currency", value: currency, inline: true },
          {
            name: "Due",
            value: due.value ? `${shortCalendar(due.value)}\n${relTs(due.value)}` : "_Not set_",
            inline: true,
          },
          { name: "Status", value: "APPROVED", inline: true },
          {
            name: "Notes",
            value: notes.length > 0 ? clip(notes, 200) : "_None_",
            inline: false,
          },
        ],
        ...thumbnail(ctx, ASSET_LOGO),
      }),
    ],
    components: [
      row(
        button({ id: "v:panel", label: "Open admin panel", style: BTN_PRIMARY, emoji: "🌲" }),
        button({ id: "hire:restart", label: "Create another", style: BTN_SECONDARY, emoji: "🪶" }),
      ),
    ],
  };
}

function errorPayload(ctx: ViewCtx, title: string, description: string, color = COLOR_DANGER): DiscordPayload {
  return { embeds: [makeEmbed(ctx, { title, description, color })] };
}

function sanitizePayload(payload: DiscordPayload): DiscordPayload {
  if (!payload.components) return payload;
  const seen = new Set<string>();
  const cleaned = payload.components
    .map((row) => ({
      ...row,
      components: row.components.filter((b) => {
        if (!b.custom_id) return true;
        if (seen.has(b.custom_id)) {
          console.warn("[discord] dropping duplicate custom_id", b.custom_id);
          return false;
        }
        seen.add(b.custom_id);
        return true;
      }),
    }))
    .filter((row) => row.components.length > 0);
  return { ...payload, components: cleaned };
}

type DiscordMessageRecord = { id: string };

function pendingBoardStateKey(): string {
  return `pending:board:${PENDING_BOARD_CHANNEL_ID}`;
}

async function discordBotWrite(
  path: string,
  method: "POST" | "PATCH",
  body: Record<string, unknown>,
): Promise<DiscordMessageRecord | null> {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return null;
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${token}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error("[discord pending board]", method, path, res.status, await res.text().catch(() => ""));
    return null;
  }
  return await res.json().catch(() => null);
}

async function syncPendingPaymentsBoard(): Promise<void> {
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (!guildId) return;

  const payload = sanitizePayload(await pendingPaymentsBoardPayload({ assetBase: null, userId: null }));
  const body = {
    content: payload.content,
    embeds: payload.embeds,
    components: payload.components,
    allowed_mentions: { parse: [] },
  };
  const db = getDb();
  const [state] = await db
    .select({ metadata: discordSyncState.metadata })
    .from(discordSyncState)
    .where(eq(discordSyncState.key, pendingBoardStateKey()))
    .limit(1);

  const existingMessageId = typeof state?.metadata?.messageId === "string" ? state.metadata.messageId : null;
  let message = existingMessageId
    ? await discordBotWrite(`/channels/${PENDING_BOARD_CHANNEL_ID}/messages/${existingMessageId}`, "PATCH", body)
    : null;

  if (!message) {
    message = await discordBotWrite(`/channels/${PENDING_BOARD_CHANNEL_ID}/messages`, "POST", body);
  }
  if (!message?.id) return;

  await db
    .insert(discordSyncState)
    .values({
      key: pendingBoardStateKey(),
      guildId,
      scope: "pending_board",
      channelId: PENDING_BOARD_CHANNEL_ID,
      metadata: { messageId: message.id } as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordSyncState.key,
      set: {
        channelId: PENDING_BOARD_CHANNEL_ID,
        metadata: { messageId: message.id } as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });
}

/* ---------- public announcements ---------- */

function formatAnnouncementAmount(amount: number, currency: string): string {
  if (isRobuxCurrency(currency)) return fmtRobux(amount);
  return formatUsd(amount);
}

/**
 * Resolve `{ name, role }` from a commitment's `person_label`.
 *
 * Possible label shapes (from `composeCommitmentPersonLabel`):
 *   "Coffee · Builder"  → { name: "Coffee", role: "Builder" }
 *   "??? · Scripter"    → { name: null,     role: "Scripter" }  (open hire)
 *   "Ads"               → { name: null,     role: "Ads" }       (budget line)
 */
function announcementIdentity(personLabel: string): { name: string | null; role: string } {
  const parsed = parseCommitmentPersonSlot(personLabel);
  if (parsed.kind === "person_slot") {
    return { name: parsed.person, role: parsed.slot ?? "Team" };
  }
  return { name: null, role: parsed.slot ?? parsed.displayPrimary };
}

function announcementSubject(identity: { name: string | null; role: string }): string {
  if (identity.name) return `**${identity.name}** (${identity.role})`;
  return `**${identity.role}**`;
}

function buildPayAnnouncementEmbed(opts: {
  ctx: ViewCtx;
  name: string | null;
  role: string;
  amountText: string;
  projectName: string;
}): DiscordEmbed {
  const unix = Math.floor(Date.now() / 1000);
  const subject = announcementSubject({ name: opts.name, role: opts.role });
  return makeEmbed(opts.ctx, {
    color: COLOR_CANOPY,
    description: `💰  ${subject} was paid **${opts.amountText}** for **${opts.projectName}** on <t:${unix}:D>!`,
  });
}

function buildHireAnnouncementEmbed(opts: {
  ctx: ViewCtx;
  name: string | null;
  role: string;
  amountText: string;
  projectName: string;
}): DiscordEmbed {
  const unix = Math.floor(Date.now() / 1000);
  const subject = announcementSubject({ name: opts.name, role: opts.role });
  return makeEmbed(opts.ctx, {
    color: COLOR_GOLD,
    description: `🪶  ${subject} was hired for **${opts.amountText}** on **${opts.projectName}** on <t:${unix}:D>!`,
  });
}

async function sendFollowup(applicationId: string, token: string, payload: DiscordPayload): Promise<void> {
  const url = `https://discord.com/api/v10/webhooks/${applicationId}/${token}/messages/@original`;
  const safe = sanitizePayload({ ...payload });
  delete safe.flags;
  try {
    const res = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(safe),
    });
    if (res.ok) return;
    const text = await res.text();
    console.error("[discord followup]", res.status, text);
    // Best-effort fallback so the user doesn't see infinite "thinking…"
    const fallback = {
      embeds: [
        {
          title: "⚠️  Discord rejected the response",
          description:
            "Your action ran, but the response payload was rejected by Discord. Check the server logs for `[discord followup]` to see why.",
          color: COLOR_DANGER,
          footer: { text: `Status ${res.status}` },
        },
      ],
    };
    try {
      await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fallback),
      });
    } catch (inner) {
      console.error("[discord followup fallback]", inner);
    }
  } catch (e) {
    console.error("[discord followup]", e);
  }
}

async function safeRender<T>(builder: () => Promise<T> | T, fallback: (error: unknown) => T): Promise<T> {
  try {
    return await builder();
  } catch (e) {
    console.error("[discord render]", e);
    return fallback(e);
  }
}

/* ---------- main handler ---------- */

export async function triggerDiscordAutomation(input: {
  kind: "onboarding" | "payment_initiation";
  channelId: string;
  actorId: string;
  personId?: string;
  personLabel?: string;
  commitmentId?: string;
  requestId?: string;
}): Promise<{ kind: string; posted: boolean; payload?: DiscordPayload; messageId?: string; detail: string }> {
  const ctx: ViewCtx = {
    requestId: input.requestId ?? `mcp-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    assetBase: process.env.PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || null,
    userId: input.actorId,
    channelId: input.channelId,
  };

  if (input.kind === "payment_initiation") {
    if (!input.commitmentId) throw new Error("commitmentId is required for payment_initiation.");
    const payload = await createPaymentInitiationAction(input.commitmentId, input.channelId, ctx);
    return { kind: input.kind, posted: true, payload, detail: "Payment initiation flow posted by the MCP." };
  }

  if (!input.personId || !input.personLabel) throw new Error("personId and personLabel are required for onboarding.");
  const rawInteraction: RawInteraction = {
    type: 2,
    id: ctx.requestId ?? "mcp-trigger",
    token: "mcp-trigger",
    guild_id: process.env.DISCORD_GUILD_ID,
    channel_id: input.channelId,
    user: { id: input.actorId, username: input.actorId },
    member: { roles: [process.env.ONBOARDING_OWNER_ROLE_ID ?? "000000000000000000"] },
    data: {
      name: "onboard",
      options: [{ name: "person", type: 6, value: input.personId }],
      resolved: { users: { [input.personId]: { id: input.personId, username: input.personLabel } } },
    },
  };
  const payload = (await handleOnboardingCommand("onboard", rawInteraction)) as unknown as DiscordPayload;
  const posted = await discordBotWrite(`/channels/${input.channelId}/messages`, "POST", {
    content: payload.content,
    embeds: payload.embeds,
    components: payload.components,
    allowed_mentions: payload.allowed_mentions,
  });
  return { kind: input.kind, posted: Boolean(posted?.id), payload, messageId: posted?.id, detail: "Onboarding project picker posted by the MCP." };
}

export async function refreshActivePaymentInitiationMessages(): Promise<{ refreshed: number; skipped: number }> {
  const db = getDb();
  const rows = await db
    .select({ id: paymentInitiations.id, messageId: paymentInitiations.messageId, channelId: paymentInitiations.channelId })
    .from(paymentInitiations)
    .where(isNull(paymentInitiations.ownerCompletedAt));
  let refreshed = 0;
  let skipped = 0;
  for (const row of rows) {
    if (!row.messageId) {
      skipped++;
      continue;
    }
    const initiation = await getPaymentInitiationById(row.id);
    const item = initiation ? await findDiscordCommitment(initiation.commitmentId) : null;
    if (!initiation || !item) {
      skipped++;
      continue;
    }
    const payload = buildPaymentInitiationMessage(
      { assetBase: process.env.PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || null, userId: "system", channelId: row.channelId },
      item,
      initiation,
    );
    const updated = await discordBotWrite(`/channels/${row.channelId}/messages/${row.messageId}`, "PATCH", {
      content: "Live payment status",
      embeds: payload.embeds,
      components: payload.components,
      allowed_mentions: { parse: [] },
    });
    if (updated) refreshed++;
    else skipped++;
  }
  return { refreshed, skipped };
}

export async function POST(request: Request) {
  const publicKey = process.env.DISCORD_PUBLIC_KEY;
  const applicationId = process.env.DISCORD_APPLICATION_ID;
  if (!publicKey) {
    return new Response("Missing DISCORD_PUBLIC_KEY", { status: 500 });
  }
  if (!applicationId) {
    return new Response("Missing DISCORD_APPLICATION_ID", { status: 500 });
  }

  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");
  if (!signature || !timestamp) {
    return new Response("Missing signature", { status: 401 });
  }

  const body = await request.text();
  if (!verifyRequest(publicKey, signature, timestamp, body)) {
    return new Response("Invalid signature", { status: 401 });
  }

  const interaction = JSON.parse(body) as DiscordInteraction;

  if (interaction.type === 1) {
    return Response.json({ type: 1 });
  }

  if (!allowsTrubooTeamsCommands(process.env, interaction.guild_id)) {
    return Response.json({ type: RESPONSE_CHANNEL_MESSAGE, data: { flags: EPHEMERAL, content: "Truboo’s Teams commands and controls are not enabled in this server." } });
  }

  const uid = discordUserId(interaction);
  const ctx: ViewCtx = { requestId: interaction.id, assetBase: getAssetBase(request), userId: uid, channelId: interaction.channel_id ?? null };
  const token = interaction.token;

  // Onboarding interactions have their own role/identity authorization (managers
  // and even the new hire are not on the admin allowlist), so they bypass the
  // admin gate here and are checked inside the onboarding handlers.
  const rawCustomId = interaction.data?.custom_id ?? "";
  const isOnboardingInteraction =
    (interaction.type === 2 && isOnboardingCommandName(interaction.data?.name ?? "")) ||
    ((interaction.type === 3 || interaction.type === 5) && rawCustomId.startsWith("onb:"));
  const isPaymentInitiationInteraction =
    (interaction.type === 3 || interaction.type === 5) &&
    (rawCustomId.startsWith("initiate:") || rawCustomId.startsWith(MODAL_INITIATE_DETAILS_PREFIX));

  if (!uid || (!isDiscordAdminUser(uid) && !isOnboardingInteraction && !isPaymentInitiationInteraction)) {
    return Response.json({
      type: RESPONSE_CHANNEL_MESSAGE,
      data: {
        flags: EPHEMERAL,
        embeds: [
          makeEmbed(ctx, {
            title: "🔒  Not authorized",
            description: "Your Discord user is not on the admin allowlist.",
            color: COLOR_GOLD,
            fields: [
              { name: "Status", value: "Denied", inline: true },
              { name: "Next step", value: "Ask an admin to add your Discord account.", inline: true },
            ],
          }),
        ],
      },
    });
  }

  if (interaction.type === 3) {
    const raw = interaction.data?.custom_id ?? "";

    if (raw.startsWith("onb:")) {
      const rawInteraction = interaction as unknown as RawInteraction;
      if (raw.startsWith("onb:begin:")) {
        const authz = await authorizeOnboardingComponent(raw, rawInteraction);
        if (!authz.ok) {
          return Response.json({ type: RESPONSE_CHANNEL_MESSAGE, data: authz.payload });
        }
        after(async () => {
          let payload: DiscordPayload;
          try {
            payload = await runOnboardingComponent(raw, rawInteraction) as unknown as DiscordPayload;
          } catch (error) {
            const detail = formatOnboardingErrorMessage(error);
            console.error("[onboarding component]", raw, error);
            payload = {
              embeds: [
                makeEmbed(ctx, {
                  title: "Onboarding error",
                  description: `The onboarding action failed: ${detail}`,
                  color: COLOR_DANGER,
                }),
              ],
            };
          }
          await sendFollowup(applicationId, token, payload as DiscordPayload);
        });
        return Response.json({ type: RESPONSE_DEFERRED_UPDATE_MESSAGE });
      }
      if (raw.startsWith("onb:addmember:")) {
        const onboardingId = raw.split(":")[2] ?? "";
        return Response.json({
          type: RESPONSE_CHANNEL_MESSAGE,
          data: sanitizePayload(await onboardingAddMemberPromptPayload({ onboardingId, threadId: rawInteraction.channel_id ?? "this thread" }) as unknown as DiscordPayload),
        });
      }
      if (raw.startsWith("onb:agrreview:")) {
        return modalResponse(await buildAgreementTermsModal(raw, rawInteraction) as unknown as DiscordModalPayload);
      }
      // These controls update only their own dynamic message (such as a sign-off
      // card or manager panel). The payment requirement is a separate,
      // non-interactive agreement-thread notice and remains visible.
      const authz = await authorizeOnboardingComponent(raw, rawInteraction);
      if (!authz.ok) {
        return Response.json({ type: RESPONSE_CHANNEL_MESSAGE, data: authz.payload });
      }
      after(async () => {
        let payload: DiscordPayload;
        try {
          payload = await runOnboardingComponent(raw, rawInteraction) as unknown as DiscordPayload;
        } catch (error) {
          const detail = formatOnboardingErrorMessage(error);
          console.error("[onboarding component]", raw, error);
          payload = {
            embeds: [
              makeEmbed(ctx, {
                title: "Onboarding error",
                description: `The onboarding action failed: ${detail}`,
                color: COLOR_DANGER,
              }),
            ],
          };
        }
        await sendFollowup(applicationId, token, payload as DiscordPayload);
      });
      return Response.json({ type: RESPONSE_DEFERRED_UPDATE_MESSAGE });
    }

    if (raw === "review:select") {
      const commitmentId = interactionFirstValue(interaction);
      const payload = commitmentId
        ? await safeRender(
            () => commitmentPanelView(commitmentId, ctx, { source: "review" }),
            () => errorPayload(ctx, "Review failed", "Something went wrong opening that commitment."),
          )
        : await reviewView(ctx);
      return updateMessageResponse(payload);
    }

    if (raw.startsWith("commitments:")) {
      const parts = raw.split(":");
      const action = parts[1] ?? "";
      const sessionKey = parts[2] ?? "";
      const existing = normalizeCommitmentsPanelState(await loadCommitmentsPanelState(sessionKey));

      if (action === "search") {
        return modalResponse(commitmentsSearchModal(sessionKey, existing.search));
      }
      if (action === "clear") {
        return updateMessageResponse(await commitmentsView(ctx, { sessionKey, state: defaultCommitmentsPanelState() }));
      }
      if (action === "status") {
        return updateMessageResponse(await commitmentsView(ctx, {
          sessionKey,
          state: { ...existing, page: 0, status: parseCommitmentsPanelStatus(parts[3] ?? "ALL") },
        }));
      }
      if (action === "page") {
        return updateMessageResponse(await commitmentsView(ctx, {
          sessionKey,
          state: { ...existing, page: Number(parts[3] ?? "0") },
        }));
      }
      if (action === "project") {
        const projectValue = interactionFirstValue(interaction);
        return updateMessageResponse(await commitmentsView(ctx, {
          sessionKey,
          state: { ...existing, page: 0, projectId: projectValue === "__all__" ? null : projectValue },
        }));
      }
    }

    if (raw === "pending:mark_pick") {
      const payload = await safeRender(
        () => runCommitmentSearchAction(ctx, "", { kind: "pending" }),
        () => errorPayload(ctx, "Pending picker failed", "Something went wrong loading eligible commitments."),
      );
      return updateMessageResponse(payload);
    }

    if (raw === "pending:resync") {
      await syncPendingPaymentsBoard();
      const payload = ctx.channelId === PENDING_BOARD_CHANNEL_ID
        ? await pendingPaymentsBoardPayload(ctx)
        : await pendingPaymentsView(ctx);
      return updateMessageResponse(payload);
    }

    if (raw === "initiate:select") {
      const commitmentId = interactionFirstValue(interaction);
      if (!commitmentId || !ctx.channelId) {
        return ephemeralMessageResponse(errorPayload(ctx, "No commitment selected", "Pick a commitment to continue.", COLOR_GOLD));
      }
      const payload = await safeRender(
        () => createPaymentInitiationAction(commitmentId, ctx.channelId!, ctx),
        () => errorPayload(ctx, "Initiation failed", "Something went wrong starting that payment initiation."),
      );
      return updateMessageResponse(payload);
    }

    if (raw.startsWith("initiate:linkpick:")) {
      const commitmentId = raw.slice("initiate:linkpick:".length);
      const selectedUserId = interactionFirstValue(interaction);
      if (!commitmentId || !selectedUserId || !ctx.channelId) {
        return ephemeralMessageResponse(errorPayload(ctx, "Missing hire", "Pick the Discord user you want to link to this commitment.", COLOR_GOLD));
      }
      const payload = await safeRender(
        () => createPaymentInitiationAction(commitmentId, ctx.channelId!, ctx, { linkedHireDiscordUserId: selectedUserId }),
        () => errorPayload(ctx, "Link failed", "Something went wrong linking that user to the commitment."),
      );
      return updateMessageResponse(payload);
    }

    if (raw.startsWith("initiate:")) {
      const [, action = "", initiationId = ""] = raw.split(":");
      const initiation = await getPaymentInitiationById(initiationId);
      if (!initiation) {
        return ephemeralMessageResponse(errorPayload(ctx, "Initiation not found", "That payment initiation no longer exists.", COLOR_GOLD));
      }
      const item = await findDiscordCommitment(initiation.commitmentId);
      if (!item) {
        return ephemeralMessageResponse(errorPayload(ctx, "Commitment not found", "That linked commitment could not be found.", COLOR_GOLD));
      }

      if (action === "details") {
        if (ctx.userId !== initiation.hireDiscordUserId) {
          return ephemeralMessageResponse(errorPayload(ctx, "Not your button", "Only the hire on this commitment can enter payment details.", COLOR_GOLD));
        }
        return ephemeralMessageResponse(paymentInitiationMethodPrompt(initiation.id, ctx, isRobuxCurrency(item.currency)));
      }

      if (action === "method") {
        if (ctx.userId !== initiation.hireDiscordUserId) {
          return ephemeralMessageResponse(errorPayload(ctx, "Not your button", "Only the hire on this commitment can enter payment details.", COLOR_GOLD));
        }
        const method = parsePaymentInitiationMethod(raw.split(":")[3] ?? "");
        if (!method) {
          return ephemeralMessageResponse(errorPayload(ctx, "Invalid method", "Pick PayPal, Wise, crypto via Solana, or Other.", COLOR_GOLD));
        }
        if (method === "robux" && !isRobuxCurrency(item.currency)) {
          return ephemeralMessageResponse(errorPayload(ctx, "Robux unavailable", "Robux via Roblox Group is only available for Robux commitments.", COLOR_GOLD));
        }
        return modalResponse(paymentInitiationStructuredModal(initiation.id, method));
      }

      if (action === "owner") {
        if (!isOwner(interaction as unknown as RawInteraction)) {
          return ephemeralMessageResponse(errorPayload(ctx, "Owners only", "Only an owner can approve this payment initiation.", COLOR_GOLD));
        }
        const db = getDb();
        await db
          .update(paymentInitiations)
          .set({
            ownerApprovedAt: new Date(),
            ownerApprovedByDiscordUserId: ctx.userId,
            status: initiation.hireProvidedAt ? "awaiting_owner_completion" : "awaiting_owner",
            updatedAt: new Date(),
          })
          .where(eq(paymentInitiations.id, initiation.id));
        await maybeNotifyOwnerAboutInitiation(initiation.id);
        const updated = await getPaymentInitiationById(initiation.id);
        return updateMessageResponse(buildPaymentInitiationMessage(ctx, item, updated ?? initiation));
      }

      if (action === "paid") {
        if (!isOwner(interaction as unknown as RawInteraction)) {
          return ephemeralMessageResponse(errorPayload(ctx, "Owners only", "Any owner can mark this payment as complete.", COLOR_GOLD));
        }
        if (!paymentInitiationReadyForOwner(initiation)) {
          return ephemeralMessageResponse(errorPayload(ctx, "Not ready", "The hire details and owner approval both need to be done first.", COLOR_GOLD));
        }
        const amountToRecord = item.pending > 0.005 ? item.pending : item.remaining;
        const db = getDb();
        const paymentMethod = initiation.hirePaymentDetails?.match(/^Method:\s*(.+)$/mi)?.[1]?.trim() || "Owner payment";
        await saveDiscordPayment(initiation.commitmentId,{amount:amountToRecord.toFixed(2),status:'Recorded',method:paymentMethod,reference:null,notes:initiation.hirePaymentDetails?.trim()||'Initiated payout'},ctx,initiation.id);
        await db
          .update(paymentInitiations)
          .set({
            ownerCompletedAt: new Date(),
            ownerCompletedByDiscordUserId: ctx.userId,
            status: "paid",
            updatedAt: new Date(),
          })
          .where(eq(paymentInitiations.id, initiation.id));
        revalidatePath("/admin");
        revalidatePath("/admin/payments");
        revalidatePath("/admin/commitments");
        revalidatePath(`/admin/projects/${initiation.projectId}`);
        const updated = await getPaymentInitiationById(initiation.id);
        return updateMessageResponse(buildPaymentInitiationMessage(ctx, await findDiscordCommitment(initiation.commitmentId) ?? item, updated ?? initiation));
      }
    }

    if (raw.startsWith("commitment:")) {
      if (raw.startsWith("commitment:pick:")) {
        const commitmentId = interactionFirstValue(interaction);
        const action = parseCommitmentPickAction(raw.split(":"));
        if (!commitmentId || !action) {
          return ephemeralMessageResponse(errorPayload(ctx, "No commitment selected", "Pick a commitment to continue.", COLOR_GOLD));
        }
        const payload = await safeRender(
          () => applyCommitmentQuickAction(commitmentId, action, ctx),
          () => errorPayload(ctx, "Commitment action failed", "Something went wrong updating that commitment."),
        );
        return updateMessageResponse(payload);
      }

      if (raw === "commitment:select" || raw.startsWith("commitment:select:")) {
        const sessionKey = raw.split(":")[2] ?? "";
        const commitmentId = interactionFirstValue(interaction);
        const payload = commitmentId
          ? await safeRender(
              () => commitmentPanelView(commitmentId, ctx),
              () => errorPayload(ctx, "Commitment failed", "Something went wrong rendering that commitment."),
            )
          : await commitmentsView(ctx, sessionKey ? { sessionKey } : undefined);
        return updateMessageResponse(payload);
      }

      const parts = raw.split(":");
      const action = parts[1] ?? "";
      const commitmentId = parts[2] ?? "";
      if (action === "status") {
        const status = parts[3];
        if (status === "APPROVED" || status === "PLANNED" || status === "CANCELLED") {
          const payload = await safeRender(
            () => setCommitmentStatus(commitmentId, status, ctx),
            () => errorPayload(ctx, "Status failed", "Something went wrong updating that commitment."),
          );
          return updateMessageResponse(payload);
        }
      }
      if (action === "review") {
        const payload = await safeRender(
          () => setCommitmentReview(commitmentId, parts[3] === "1", ctx, parts[4] === "review" ? { source: "review" } : undefined),
          () => errorPayload(ctx, "Review failed", "Something went wrong updating review status."),
        );
        return updateMessageResponse(payload);
      }
      if (action === "pending" || action === "paid") {
        const payload = await safeRender(
          () => createCommitmentPayment({ commitmentId, status: action === "pending" ? "Pending" : "Recorded" }, ctx),
          () => errorPayload(ctx, "Payment failed", "Something went wrong saving that payment."),
        );
        return updateMessageResponse(payload);
      }
      if (action === "edit") {
        const modal = await projectEditModal(commitmentId, parts[3] === "review" ? "review" : undefined);
        if (!modal) {
          return ephemeralMessageResponse(errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD));
        }
        return modalResponse(modal);
      }
    }

    if (raw.startsWith("project:")) {
      if (raw.startsWith("project:select:")) {
        const projectId = interactionFirstValue(interaction);
        const payload = projectId
          ? await safeRender(
              () => projectPanelView(projectId, ctx),
              () => errorPayload(ctx, "Project failed", "Something went wrong rendering that project."),
            )
          : await projectsPickerView(Number(raw.split(":")[2] ?? "0"), ctx);
        return updateMessageResponse(payload);
      }

      if (raw.startsWith("project:add:")) {
        const projectId = raw.slice("project:add:".length);
        return modalResponse(projectAddModal(projectId));
      }

      if (raw.startsWith("project:edit_pick:")) {
        const projectId = raw.slice("project:edit_pick:".length);
        const payload = await safeRender(
          () => projectCommitmentPickerView(projectId, ctx),
          () => errorPayload(ctx, "Edit failed", "Something went wrong loading the commitments."),
        );
        return updateMessageResponse(payload);
      }

      if (raw.startsWith("project:edit_select:")) {
        const commitmentId = interactionFirstValue(interaction);
        if (!commitmentId) {
          return ephemeralMessageResponse(errorPayload(ctx, "No commitment selected", "Pick a commitment to edit.", COLOR_GOLD));
        }
        const modal = await projectEditModal(commitmentId);
        if (!modal) {
          return ephemeralMessageResponse(errorPayload(ctx, "Commitment not found", "That commitment could not be found.", COLOR_GOLD));
        }
        return modalResponse(modal);
      }
    }

    if (raw.startsWith("hire:") || raw.startsWith("pay:")) {
      // Modal-bound wizard steps need a synchronous type-9 response.
      if (raw.startsWith("hire:next_currency:") || raw.startsWith("pay:next_method:")) {
        try {
          const result = await routeWizardComponent(raw, interaction, ctx);
          if (result.kind === "modal") return modalResponse(result.modal);
          return updateMessageResponse(result.payload);
        } catch (e) {
          console.error("[discord wizard sync]", e);
          return updateMessageResponse(
            wizardErrorPayload(ctx, raw.startsWith("pay:") ? "pay" : "hire", "Wizard error", "Something went wrong. Start over to retry."),
          );
        }
      }
      const result = await safeRender(
        () => routeWizardComponent(raw, interaction, ctx),
        () => ({ kind: "payload", payload: wizardErrorPayload(ctx, raw.startsWith("pay:") ? "pay" : "hire", "Wizard error", "Something went wrong rendering the next step.") }) as WizardRouteResult,
      );
      const payload =
        result.kind === "payload"
          ? result.payload
          : wizardErrorPayload(ctx, raw.startsWith("pay:") ? "pay" : "hire", "Wizard error", "Unexpected modal step.");
      return updateMessageResponse(payload);
    }

    if (raw.startsWith("autosync:")) {
      const parts = raw.split(":");
      const action = parts[1] ?? "";
      const sessionKey = parts[2] ?? "";
      const guildId = process.env.DISCORD_GUILD_ID ?? "";
      const db = getDb();
      const [sessionRow] = await db
        .select({ metadata: discordSyncState.metadata })
        .from(discordSyncState)
        .where(eq(discordSyncState.key, `autosync:session:${sessionKey}`))
        .limit(1);
      if (!sessionRow) return ephemeralMessageResponse(errorPayload(ctx, "Session expired", "Run `/ops autosync` to start a new session.", COLOR_GOLD));
      type AutosyncSession = { matches: AutosyncMatch[]; currentIndex: number };
      const session = sessionRow.metadata as AutosyncSession;
      const { matches } = session;
      let { currentIndex } = session;
      const match = matches[currentIndex];

      if (action === "done") {
        currentIndex = matches.length;
      } else if (action === "c" && match && (match.channelId || match.categoryId)) {
        try {
          await db.insert(projectDiscordLinks).values({
            projectId: match.projectId,
            guildId,
            channelId: match.channelId ?? null,
            categoryId: match.categoryId ?? null,
            source: "autosync",
            notes: `Auto-synced by /ops autosync (score: ${match.score})`,
            createdByDiscordUserId: ctx.userId ?? null,
          });
          matches[currentIndex].status = "confirmed";
        } catch { /* already linked */ }
        currentIndex++;
      } else {
        if (match) matches[currentIndex].status = "skipped";
        currentIndex++;
      }

      await db
        .update(discordSyncState)
        .set({ metadata: { matches, currentIndex } as Record<string, unknown>, updatedAt: new Date() })
        .where(eq(discordSyncState.key, `autosync:session:${sessionKey}`));
      return updateMessageResponse(buildAutosyncEmbed(ctx, matches, currentIndex, sessionKey));
    }

    const viewId = raw.startsWith("v:") ? raw.slice(2) : "panel";
    const view = await safeRender(
      () => renderView(viewId, ctx),
      () => errorPayload(ctx, "Render failed", "Something went wrong rendering that view."),
    );
    return updateMessageResponse(view);
  }

  if (interaction.type === 5) {
    if (rawCustomId.startsWith("onb:agrterms:")) {
      const rawInteraction = interaction as unknown as RawInteraction;
      after(async () => {
        const payload = await safeRender(
          () => handleAgreementTermsSubmit(rawInteraction),
          () => ({ flags: EPHEMERAL, embeds: [makeEmbed(ctx, { title: "Agreement failed", description: "Something went wrong posting the sign-off. Try again.", color: COLOR_DANGER })] }),
        );
        await sendFollowup(applicationId, token, payload as DiscordPayload);
      });
      return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: { flags: EPHEMERAL } });
    }
    after(async () => {
      const payload = await safeRender(
        () => handleModalSubmit(interaction, ctx),
        () => errorPayload(ctx, "Form failed", "An unexpected error processed the form. Try again or check the server logs."),
      );
      await sendFollowup(applicationId, token, payload);
    });
    return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: { flags: EPHEMERAL } });
  }

  if (interaction.type !== 2) {
    return Response.json({
      type: RESPONSE_CHANNEL_MESSAGE,
      data: {
        flags: EPHEMERAL,
        embeds: [makeEmbed(ctx, { title: "Unsupported interaction", description: "This endpoint only handles slash commands and buttons.", color: COLOR_DANGER })],
      },
    });
  }

  const commandName = interaction.data?.name ?? "";
  if (isOnboardingCommandName(commandName)) {
    const rawInteraction = interaction as unknown as RawInteraction;
    after(async () => {
      const payload = await safeRender(
        () => handleOnboardingCommand(commandName, rawInteraction),
        (error) => {
          console.error("[onboarding command failed]", {
            command: commandName,
            interactionId: interaction.id,
            guildId: interaction.guild_id,
            channelId: interaction.channel_id,
          }, error);
          return { flags: EPHEMERAL, embeds: [makeEmbed(ctx, {
            title: "Command failed",
            description: `An unexpected error occurred while running \`/${commandName}\`. Share reference \`${interaction.id}\` with an administrator so they can find the server error.`,
            color: COLOR_DANGER,
          })] };
        },
      );
      await sendFollowup(applicationId, token, payload as DiscordPayload);
    });
    return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: { flags: EPHEMERAL } });
  }
  if (commandName === "pay") {
    after(async () => {
      const payload = await safeRender(
        () => payStudioStep(ctx),
        () => wizardErrorPayload(ctx, "pay", "Wizard error", "Could not start the payment wizard."),
      );
      await sendFollowup(applicationId, token, payload);
    });
    return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: { flags: EPHEMERAL } });
  }
  if (commandName === "hire") {
    after(async () => {
      const payload = await safeRender(
        () => hireStudioStep(ctx),
        () => wizardErrorPayload(ctx, "hire", "Wizard error", "Could not start the hire wizard."),
      );
      await sendFollowup(applicationId, token, payload);
    });
    return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: { flags: EPHEMERAL } });
  }

  after(async () => {
    const payload = await safeRender(
      () => handleSlashCommand(interaction, ctx),
      () => errorPayload(ctx, "Command failed", "An unexpected error ran the command. Try again or check the server logs."),
    );
    await sendFollowup(applicationId, token, payload);
  });
  return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: { flags: EPHEMERAL } });
}





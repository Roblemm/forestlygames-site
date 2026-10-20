import {isActiveProject} from "@/lib/ops/project-status";
/**
 * Post-join onboarding system.
 *
 * Everything here runs off the HTTP interactions endpoint using the bot token
 * for REST side effects (posting/editing messages, adding thread members,
 * granting roles). It intentionally does NOT depend on the long-running Gateway
 * worker being online — a manager can drive a full onboarding while the worker
 * is off.
 *
 * Flow (the "after the person joins" chunk):
 *   1. Manager runs /onboard @person
 *        -> picks from active projects in a private dropdown
 *        -> creates a projectOnboardings record
 *        -> creates an agreement thread for the hire
 *        -> gets a private live status panel
 *   2. Manager runs /begin-agreement @person inside the bot-created thread
 *        -> bot adds the hire to the thread
 *        -> manager picks an existing open budget line or a new one
 *        -> manager fills terms (role, amount, due date, notes) in a modal
 *        -> bot posts a three-way sign-off message (hire / manager / owner)
 *   3. All three sign off
 *        -> commitment is created (fills the open role if chosen)
 *        -> hire is granted PartnerStudio Access + Active Developer roles
 *        -> onboarding panel advances, rules are posted, logs are written
 *   4. Manager runs /add-here @person in any project thread (category-checked)
 *      to grant thread access; /remove-here reverses it.
 */

import { and, desc, eq, isNull } from "drizzle-orm";

import { getDb } from "../../db";
import {
  agreementThreads,
  commitments,
  developerProjectMemberships,
  discordUsers,
  openRoles,
  projectOnboardings,
} from "../../db/schema";
import { getProjectById, getProjectsWithStudios, nextCommitmentPublicCode } from "@/lib/budget/queries";
import { composeDiscordCommitmentLabel } from "@/lib/commitment-person-slot";

/* ------------------------------------------------------------------ config */

const DISCORD_API = "https://discord.com/api/v10";

function envId(name: string, fallback: string): string {
  const v = process.env[name]?.trim();
  return v && /^\d{10,32}$/.test(v) ? v : fallback;
}

export const ONBOARDING_CONFIG = {
  ownerRoleId: envId("ONBOARDING_OWNER_ROLE_ID", "1491942285393399868"),
  ownerMentionRoleId: envId("ONBOARDING_OWNER_MENTION_ROLE_ID", "850543724022595654"),
  programManagerRoleId: envId("ONBOARDING_PROGRAM_MANAGER_ROLE_ID", "1525090949942743243"),
  programManagerMentionRoleId: envId("ONBOARDING_PROGRAM_MANAGER_ROLE_ID", "1525090949942743243"),
  managerRoleId: envId("ONBOARDING_MANAGER_ROLE_ID", "1525129998879424623"),
  activeDeveloperRoleId: envId("ONBOARDING_ACTIVE_DEV_ROLE_ID", "850544252483534899"),
  gmgAccessRoleId: envId("ONBOARDING_PartnerStudio_ACCESS_ROLE_ID", "1477750579563462718"),
  termsChannelId: envId("ONBOARDING_TERMS_CHANNEL_ID", "1469700905669492887"),
  createPrivateChannelId: envId("ONBOARDING_CREATE_PRIVATE_CHANNEL_ID", "1473745329353392188"),
  ownerLogChannelId: envId("ONBOARDING_OWNER_LOG_CHANNEL_ID", "1306597648144531506"),
  managerLogChannelId: envId("ONBOARDING_MANAGER_LOG_CHANNEL_ID", "1524537888682016829"),
  gmgCategoryId: envId("ONBOARDING_PartnerStudio_CATEGORY_ID", "1481462319119601836"),
};

export const ONBOARDING_COMMAND_NAMES = new Set([
  "onboard",
  "begin-agreement",
  "add-here",
  "remove-here",
]);

export function isOnboardingCommandName(name: string): boolean {
  return ONBOARDING_COMMAND_NAMES.has(name as (typeof ONBOARDING_COMMAND_NAMES extends Set<infer T> ? T : never));
}

type OnboardingProjectChoice = {
  id: string;
  name: string;
  studioName: string;
};

const COLOR = {
  forest: 0x5fca94,
  gold: 0xd4a254,
  azure: 0x6a7cff,
  danger: 0xd95f5f,
  green: 0x38a872,
  slate: 0x4b5563,
};

const EPHEMERAL = 64;
const FOOTER = "ForestlyGames onboarding";
const ONBOARDING_DEBOUNCE_MS = 60_000;
type AgreementReviewDefault = "needs_review" | "review_done";
const onboardingDebounce = new Map<string, number>();

/* -------------------------------------------------------------- interaction */

export type RawInteraction = {
  type: number;
  id: string;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: {
    user?: { id: string; username?: string; global_name?: string | null };
    roles?: string[];
    nick?: string | null;
  };
  user?: { id: string; username?: string; global_name?: string | null };
  message?: { id?: string };
  data?: {
    name?: string;
    custom_id?: string;
    values?: string[];
    options?: Array<{ name: string; type: number; value?: string | number }>;
    resolved?: {
      users?: Record<string, { id: string; username?: string; global_name?: string | null }>;
      members?: Record<string, { nick?: string | null }>;
    };
    components?: Array<{ components?: Array<{ custom_id?: string; value?: string }> }>;
  };
};

/* --------------------------------------------------------------- rest layer */

function botToken(): string | null {
  const v = process.env.DISCORD_BOT_TOKEN?.trim();
  return v ? v : null;
}

function guildId(): string {
  return process.env.DISCORD_GUILD_ID?.trim() ?? "";
}

async function discordFetch(path: string, init: RequestInit): Promise<Response | null> {
  const token = botToken();
  if (!token) {
    console.warn("[onboarding] DISCORD_BOT_TOKEN missing; REST call suppressed", path);
    return null;
  }
  try {
    const res = await fetch(`${DISCORD_API}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bot ${token}`,
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok && res.status !== 204) {
      console.error("[onboarding rest]", init.method, path, res.status, await res.text().catch(() => ""));
    }
    return res;
  } catch (e) {
    console.error("[onboarding rest]", init.method, path, e);
    return null;
  }
}

async function postChannelMessage(
  channelId: string,
  body: Record<string, unknown>,
): Promise<string | null> {
  const res = await discordFetch(`/channels/${channelId}/messages`, {
    method: "POST",
    body: JSON.stringify({ allowed_mentions: { parse: [] }, ...body }),
  });
  if (!res || !res.ok) return null;
  const json = (await res.json().catch(() => null)) as { id?: string } | null;
  return json?.id ?? null;
}

async function editChannelMessage(
  channelId: string,
  messageId: string,
  body: Record<string, unknown>,
): Promise<boolean> {
  const res = await discordFetch(`/channels/${channelId}/messages/${messageId}`, {
    method: "PATCH",
    body: JSON.stringify({ allowed_mentions: { parse: [] }, ...body }),
  });
  return !!res && res.ok;
}

async function createAgreementThread(parentChannelId: string, name: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const res = await discordFetch(`/channels/${parentChannelId}/threads`, {
    method: "POST",
    body: JSON.stringify({
      name: trimmed.slice(0, 100),
      type: 12,
      invitable: false,
      auto_archive_duration: 10080,
    }),
  });
  if (!res || !res.ok) return null;
  const json = (await res.json().catch(() => null)) as { id?: string } | null;
  return json?.id ?? null;
}

async function addThreadMember(threadId: string, userId: string): Promise<boolean> {
  const res = await discordFetch(`/channels/${threadId}/thread-members/${userId}`, { method: "PUT" });
  return !!res && (res.ok || res.status === 204);
}

async function removeThreadMember(threadId: string, userId: string): Promise<boolean> {
  const res = await discordFetch(`/channels/${threadId}/thread-members/${userId}`, { method: "DELETE" });
  return !!res && (res.ok || res.status === 204);
}

async function renameThread(threadId: string, name: string): Promise<boolean> {
  const trimmed = name.trim();
  if (!trimmed) return false;
  const res = await discordFetch(`/channels/${threadId}`, {
    method: "PATCH",
    body: JSON.stringify({ name: trimmed.slice(0, 100) }),
  });
  return !!res && res.ok;
}

async function grantRole(userId: string, roleId: string): Promise<boolean> {
  const g = guildId();
  if (!g) return false;
  const res = await discordFetch(`/guilds/${g}/members/${userId}/roles/${roleId}`, { method: "PUT" });
  return !!res && (res.ok || res.status === 204);
}

async function getGuildMember(userId: string): Promise<{ roles?: string[] } | null> {
  const g = guildId();
  if (!g) return null;
  const res = await discordFetch(`/guilds/${g}/members/${userId}`, { method: "GET" });
  if (!res || !res.ok) return null;
  return (await res.json().catch(() => null)) as { roles?: string[] } | null;
}

async function getChannel(channelId: string): Promise<{ id: string; parent_id?: string | null; type?: number } | null> {
  const res = await discordFetch(`/channels/${channelId}`, { method: "GET" });
  if (!res || !res.ok) return null;
  return (await res.json().catch(() => null)) as { id: string; parent_id?: string | null } | null;
}

/* --------------------------------------------------------------- ui helpers */

type Embed = {
  title?: string;
  description?: string;
  color?: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  footer?: { text: string };
  timestamp?: string;
};

type Payload = {
  content?: string;
  embeds?: Embed[];
  components?: unknown[];
  flags?: number;
  allowed_mentions?: {
    users?: string[];
    roles?: string[];
    parse?: string[];
  };
};

function embed(input: Embed): Embed {
  return {
    color: COLOR.forest,
    timestamp: new Date().toISOString(),
    footer: { text: FOOTER },
    ...input,
  };
}

function ephemeral(input: Embed): Payload {
  return { flags: EPHEMERAL, embeds: [embed(input)] };
}

function button(opts: { id?: string; label: string; style?: number; emoji?: string; disabled?: boolean; url?: string }) {
  return {
    type: 2,
    style: opts.url ? 5 : opts.style ?? 2,
    label: opts.label,
    ...(opts.url ? { url: opts.url } : { custom_id: opts.id }),
    ...(opts.emoji ? { emoji: { name: opts.emoji } } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
  };
}

function userSelect(opts: {
  id: string;
  placeholder?: string;
  minValues?: number;
  maxValues?: number;
  disabled?: boolean;
}) {
  return {
    type: 5,
    custom_id: opts.id,
    placeholder: opts.placeholder,
    min_values: opts.minValues ?? 1,
    max_values: opts.maxValues ?? 1,
    ...(opts.disabled ? { disabled: true } : {}),
  };
}

function actionRow(...components: unknown[]) {
  return { type: 1, components };
}

/* ---------------------------------------------------------------- auth util */

function callerId(i: RawInteraction): string {
  return i.member?.user?.id ?? i.user?.id ?? "";
}

function callerRoles(i: RawInteraction): string[] {
  return i.member?.roles ?? [];
}

function hasRole(i: RawInteraction, roleId: string): boolean {
  return callerRoles(i).includes(roleId);
}

export function isOwner(i: RawInteraction): boolean {
  return hasRole(i, ONBOARDING_CONFIG.ownerRoleId);
}

export function isManagerOrOwner(i: RawInteraction): boolean {
  return (
    hasRole(i, ONBOARDING_CONFIG.managerRoleId) ||
    hasRole(i, ONBOARDING_CONFIG.programManagerRoleId) ||
    hasRole(i, ONBOARDING_CONFIG.ownerRoleId)
  );
}

export function isManagerOrProgramManagerOrOwner(i: RawInteraction): boolean {
  return isManagerOrOwner(i);
}

function isManagerRoleId(roleId: string): boolean {
  return roleId === ONBOARDING_CONFIG.managerRoleId || roleId === ONBOARDING_CONFIG.programManagerRoleId || roleId === ONBOARDING_CONFIG.ownerRoleId;
}

/* ------------------------------------------------------------- option utils */

function optionMap(i: RawInteraction): Record<string, string> {
  const out: Record<string, string> = {};
  for (const o of i.data?.options ?? []) {
    if (o.value != null) out[o.name] = String(o.value);
  }
  return out;
}

function userOption(i: RawInteraction, name: string): { id: string; label: string } | null {
  const id = optionMap(i)[name];
  if (!id) return null;
  const member = i.data?.resolved?.members?.[id];
  const user = i.data?.resolved?.users?.[id];
  const label = member?.nick || user?.global_name || user?.username || `user ${id}`;
  return { id, label };
}

function modalValue(i: RawInteraction, id: string): string {
  for (const row of i.data?.components ?? []) {
    for (const c of row.components ?? []) {
      if (c.custom_id === id) return (c.value ?? "").trim();
    }
  }
  return "";
}

function parseUsd(value: string): number | null {
  const n = Number.parseFloat(value.replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseDate(value: string): string | null {
  const v = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : v;
}

export function agreementDeadlineField(projectDueDate: string | null): {
  label: string;
  placeholder: string;
} {
  if (projectDueDate) {
    return {
      label: `Deadline (project due ${projectDueDate})`,
      placeholder: "Enter YYYY-MM-DD",
    };
  }
  return {
    label: "Deadline (YYYY-MM-DD)",
    placeholder: "2026-08-01",
  };
}

function fmtUsd(amount: number): string {
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

function normalizePaymentCurrency(value: string | null | undefined): "USD" | "ROBUX" {
  return String(value ?? "USD").trim().toUpperCase() === "ROBUX" ? "ROBUX" : "USD";
}

function fmtPayment(amount: number, currency: string | null | undefined): string {
  return normalizePaymentCurrency(currency) === "ROBUX"
    ? `${Math.round(amount).toLocaleString("en-US")} Robux`
    : fmtUsd(amount);
}

function paymentRoute(currency: string | null | undefined): string {
  return normalizePaymentCurrency(currency) === "ROBUX"
    ? "Roblox Group payout"
    : "PayPal, Wise, or crypto via Solana";
}

export function buildAgreementThreadName(personLabel: string, role: string | null | undefined): string {
  const person = personLabel.trim() || "hire";
  const roleLabel = (role ?? "").trim();
  return roleLabel ? `${person} - ${roleLabel}`.slice(0, 100) : person.slice(0, 100);
}

export function buildAgreementReviewChoice(line: string, reviewDefault: AgreementReviewDefault): string {
  return `${line}:${reviewDefault === "needs_review" ? "r" : "d"}`;
}

export function parseAgreementReviewChoice(value: string): { line: string; reviewDefault: AgreementReviewDefault } {
  const [lineRaw = "new", reviewRaw = "r"] = value.split(":");
  return {
    line: lineRaw || "new",
    reviewDefault: reviewRaw === "d" ? "review_done" : "needs_review",
  };
}

export function agreementReviewPromptPayload(opts: {
  onboardingId: string;
  personLabel: string;
  projectName: string;
  line: string;
  lineLabel: string;
}): Payload {
  return {
    flags: EPHEMERAL,
    embeds: [
      embed({
        title: `Agreement · ${opts.personLabel}`,
        description: `Using **${opts.lineLabel}** for **${opts.projectName}**.\nPick the review state before entering the terms.`,
        color: COLOR.azure,
        fields: [
          { name: "Budget item", value: opts.lineLabel, inline: true },
          { name: "Review default", value: "Needs review", inline: true },
        ],
      }),
    ],
    components: [
      actionRow(
        button({ id: `onb:agrreview:${opts.onboardingId}:${buildAgreementReviewChoice(opts.line, "needs_review")}`, label: "Needs review", style: 1, emoji: "🟡" }),
        button({ id: `onb:agrreview:${opts.onboardingId}:${buildAgreementReviewChoice(opts.line, "review_done")}`, label: "Review done", style: 2, emoji: "✅" }),
      ),
    ],
  };
}

async function upsertDiscordUser(id: string, label: string): Promise<void> {
  const db = getDb();
  await db
    .insert(discordUsers)
    .values({ id, username: label, displayName: label, developerState: "unknown", lastSeenAt: new Date(), updatedAt: new Date() })
    .onConflictDoNothing();
}

export function interactionUserLabel(i: RawInteraction): string {
  return i.member?.nick || i.member?.user?.global_name || i.member?.user?.username || i.user?.global_name || i.user?.username || `user ${callerId(i)}`;
}

export function formatOnboardingErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('relation "project_onboardings" does not exist') || message.includes('relation "agreement_threads" does not exist') || message.includes('relation "open_roles" does not exist')) {
    return "The onboarding database schema is missing. Apply `drizzle/0015_onboarding_system.sql` and redeploy.";
  }
  return message;
}

export function selectActiveOnboardingProjects<T extends { id: string; name: string; status: string; studioName: string; isOverhead?: boolean | null }>(
  projects: T[],
): OnboardingProjectChoice[] {
  return projects
    .filter((project) => isActiveProject(project.status) && !project.isOverhead)
    .sort((a, b) => a.name.localeCompare(b.name) || a.studioName.localeCompare(b.studioName))
    .map((project) => ({
      id: project.id,
      name: project.name,
      studioName: project.studioName,
    }));
}

async function getActiveOnboardingProjects(): Promise<OnboardingProjectChoice[]> {
  return selectActiveOnboardingProjects(await getProjectsWithStudios());
}

function pageProjects(projects: OnboardingProjectChoice[], page: number): {
  page: number;
  totalPages: number;
  items: OnboardingProjectChoice[];
} {
  const totalPages = Math.max(1, Math.ceil(projects.length / 25));
  const safePage = Math.min(Math.max(page, 0), totalPages - 1);
  const start = safePage * 25;
  return {
    page: safePage,
    totalPages,
    items: projects.slice(start, start + 25),
  };
}

async function loadHireLabel(personId: string): Promise<string> {
  const db = getDb();
  const [hire] = await db.select().from(discordUsers).where(eq(discordUsers.id, personId)).limit(1);
  return hire?.displayName ?? hire?.username ?? `user ${personId}`;
}

async function getOpenRoleLabel(openRoleId: string): Promise<string | null> {
  const db = getDb();
  const [openRole] = await db.select({ role: openRoles.role }).from(openRoles).where(eq(openRoles.id, openRoleId)).limit(1);
  return openRole?.role ?? null;
}

async function findLatestAgreementThreadIdForOnboarding(onboarding: {
  discordUserId: string;
  projectId: string;
}): Promise<string | null> {
  const db = getDb();
  const [agreement] = await db
    .select({ threadId: agreementThreads.threadId })
    .from(agreementThreads)
    .where(and(eq(agreementThreads.discordUserId, onboarding.discordUserId), eq(agreementThreads.projectId, onboarding.projectId)))
    .orderBy(desc(agreementThreads.createdAt))
    .limit(1);
  return agreement?.threadId ?? null;
}

async function createOnboardingRecord(input: {
  personId: string;
  personLabel: string;
  projectId: string;
  managerId: string;
  managerLabel: string;
  role: string | null;
}): Promise<Payload> {
  const project = await getProjectById(input.projectId);
  if (!project) {
    return ephemeral({
      title: "Project not found",
      description: "That project is no longer available. Open `/onboard` again and pick another active project.",
      color: COLOR.gold,
    });
  }

  await Promise.all([
    upsertDiscordUser(input.personId, input.personLabel),
    upsertDiscordUser(input.managerId, input.managerLabel),
  ]);

  const debounceKey = `${input.personId}:${input.projectId}`;
  const lastAttempt = onboardingDebounce.get(debounceKey);
  if (lastAttempt && Date.now() - lastAttempt < ONBOARDING_DEBOUNCE_MS) {
    return ephemeral({
      title: "Onboarding already started",
      description: "That onboarding was just created. Give it a moment before trying again.",
      color: COLOR.gold,
    });
  }

  const db = getDb();
  const [existing] = await db
    .select({
      id: projectOnboardings.id,
      createdAt: projectOnboardings.createdAt,
      agreementThreadId: projectOnboardings.agreementThreadId,
      panelChannelId: projectOnboardings.panelChannelId,
      panelMessageId: projectOnboardings.panelMessageId,
    })
    .from(projectOnboardings)
    .where(and(eq(projectOnboardings.discordUserId, input.personId), eq(projectOnboardings.status, "in_progress")))
    .orderBy(desc(projectOnboardings.createdAt))
    .limit(1);

  if (existing) {
    const createdAtMs = existing.createdAt ? new Date(existing.createdAt).getTime() : 0;
    if (Number.isFinite(createdAtMs) && Date.now() - createdAtMs < ONBOARDING_DEBOUNCE_MS) {
      const existingThreadId = existing.agreementThreadId ?? (await findLatestAgreementThreadIdForOnboarding({
        discordUserId: input.personId,
        projectId: input.projectId,
      }));
    return ephemeral({
      title: "Onboarding already started",
      description: existingThreadId
        ? `I just created the private agreement thread <#${existingThreadId}> for this hire. Give it a moment before selecting the project again.`
        : "I just created onboarding for this hire. Give it a moment before selecting the project again.",
      color: COLOR.gold,
    });
  }
  }

  const [record] = await db
    .insert(projectOnboardings)
    .values({
      discordUserId: input.personId,
      projectId: input.projectId,
      managerId: input.managerId,
      role: input.role,
      status: "in_progress",
    })
    .returning({ id: projectOnboardings.id });

  const agreementThreadId = await createAgreementThread(
    ONBOARDING_CONFIG.termsChannelId,
    buildAgreementThreadName(input.personLabel, input.role),
  );

  if (agreementThreadId) {
    await db
      .insert(agreementThreads)
      .values({
        threadId: agreementThreadId,
        guildId: guildId(),
        parentChannelId: null,
        discordUserId: input.personId,
        projectId: input.projectId,
        status: "collecting",
        managerId: input.managerId,
      })
      .onConflictDoUpdate({
        target: agreementThreads.threadId,
        set: {
          guildId: guildId(),
          parentChannelId: null,
          discordUserId: input.personId,
          projectId: input.projectId,
          status: "collecting",
          managerId: input.managerId,
          updatedAt: new Date(),
        },
      });

    const welcome = onboardingThreadWelcomePayload({
      onboardingId: record.id,
      personId: input.personId,
      personLabel: input.personLabel,
    });

    await Promise.all([
      addThreadMember(agreementThreadId, input.personId),
      addThreadMember(agreementThreadId, input.managerId),
    ]);

    await postChannelMessage(agreementThreadId, welcome.welcome);
    await postChannelMessage(agreementThreadId, welcome.controls);
    await postChannelMessage(agreementThreadId, welcome.mentions);

    try {
      await db
        .update(projectOnboardings)
        .set({ agreementThreadId, updatedAt: new Date() })
        .where(eq(projectOnboardings.id, record.id));
    } catch (error) {
      console.warn("[onboarding] could not persist agreementThreadId on onboarding row", error);
    }
  }

  const panel = onboardingPanelPayload({
    onboardingId: record.id,
    personId: input.personId,
    personLabel: input.personLabel,
    projectName: project.project.name,
    role: input.role,
    agreementDone: false,
    channelAccessDone: false,
    agreementThreadId,
  });

  const panelMessage = onboardingLogPanelMessage({
    managerId: input.managerId,
    panel,
  });
  const panelMessageId = await postChannelMessage(ONBOARDING_CONFIG.managerLogChannelId, panelMessage);

  onboardingDebounce.set(debounceKey, Date.now());
  setTimeout(() => onboardingDebounce.delete(debounceKey), ONBOARDING_DEBOUNCE_MS).unref?.();

  if (panelMessageId) {
    await db
      .update(projectOnboardings)
      .set({
        panelChannelId: ONBOARDING_CONFIG.managerLogChannelId,
        panelMessageId,
        updatedAt: new Date(),
      })
      .where(eq(projectOnboardings.id, record.id));
  }

  return {
    flags: EPHEMERAL,
    embeds: [
      embed({
        title: "Onboarding started",
        description: [
          agreementThreadId
            ? `Created the agreement thread <#${agreementThreadId}>.`
            : `Started onboarding, but I couldn't create the agreement thread in <#${ONBOARDING_CONFIG.termsChannelId}>. Check the bot's permissions there.`,
          panelMessageId
            ? `Posted the onboarding panel in <#${ONBOARDING_CONFIG.managerLogChannelId}> and it will update as the hire moves through each stage.`
            : `I couldn't post the PM logs panel in <#${ONBOARDING_CONFIG.managerLogChannelId}>. Check the bot's permissions there.`,
        ].join("\n"),
        color: agreementThreadId && panelMessageId ? COLOR.green : COLOR.gold,
      }),
    ],
    components: [],
  };
}

async function onboardingProjectPickerPayload(opts: {
  callerUserId: string;
  personId: string;
  personLabel: string;
  page: number;
}): Promise<Payload> {
  const projects = await getActiveOnboardingProjects();
  if (projects.length === 0) {
    return ephemeral({
      title: "No active projects",
      description: "There are no active projects available for onboarding right now.",
      color: COLOR.gold,
    });
  }

  const paged = pageProjects(projects, opts.page);
  return {
    flags: EPHEMERAL,
    embeds: [
      embed({
        title: `Choose a project for ${opts.personLabel}`,
        description: "Only active projects are shown here. Pick one to start the onboarding panel.",
        color: COLOR.azure,
        fields: [
          { name: "Projects", value: `${projects.length} active project${projects.length === 1 ? "" : "s"} available`, inline: true },
          { name: "Page", value: `${paged.page + 1} / ${paged.totalPages}`, inline: true },
        ],
      }),
    ],
    components: [
      actionRow({
        type: 3,
        custom_id: `onb:project:${opts.callerUserId}:${opts.personId}:${paged.page}`,
        placeholder: "Select an active project...",
        options: paged.items.map((project) => ({
          label: project.name.slice(0, 100),
          value: project.id,
          description: project.studioName.slice(0, 100),
        })),
      }),
      ...(paged.totalPages > 1
        ? [
            actionRow(
              button({ id: `onb:projectpage:${opts.callerUserId}:${opts.personId}:${paged.page - 1}`, label: "Previous", style: 2, emoji: "⬅️", disabled: paged.page === 0 }),
              button({ id: `onb:projectpage:${opts.callerUserId}:${opts.personId}:${paged.page + 1}`, label: "Next", style: 2, emoji: "➡️", disabled: paged.page >= paged.totalPages - 1 }),
            ),
          ]
        : []),
    ],
  };
}

/* ------------------------------------------------------------------- /onboard */

export async function handleOnboardCommand(i: RawInteraction): Promise<Payload> {
  if (!isManagerOrOwner(i)) {
    return ephemeral({
      title: "Not a manager",
      description: "Only project managers or owners can start onboarding.",
      color: COLOR.gold,
    });
  }

  const person = userOption(i, "person");
  if (!person) {
    return ephemeral({ title: "Missing details", description: "Pick the person you want to onboard.", color: COLOR.gold });
  }

  await upsertDiscordUser(person.id, person.label);
  const managerId = callerId(i);
  return onboardingProjectPickerPayload({
    callerUserId: managerId,
    personId: person.id,
    personLabel: person.label,
    page: 0,
  });
}

export function onboardingStartPayload(panel: Payload): Payload {
  return {
    ...panel,
    flags: EPHEMERAL,
  };
}

export function onboardingLogPanelMessage(input: {
  managerId: string;
  panel: Payload;
}): Payload {
  return {
    content: `<@${input.managerId}>`,
    allowed_mentions: { users: [input.managerId] },
    embeds: input.panel.embeds,
    components: input.panel.components,
  };
}

export function onboardingPanelPayload(opts: {
  onboardingId: string;
  personId: string;
  personLabel: string;
  projectName: string;
  role: string | null;
  agreementDone: boolean;
  channelAccessDone: boolean;
  agreementThreadId?: string | null;
}): Payload {
  const check = (done: boolean) => (done ? "✅" : "⬜");
  const step1 = opts.agreementDone
    ? "Complete  **1. Agreement** - signed off by hire, manager and owner"
    : opts.agreementThreadId
      ? `In progress  **1. Agreement** - go to <#${opts.agreementThreadId}> and run \`/begin-agreement @${opts.personLabel}\``
      : `In progress  **1. Agreement** - go to <#${ONBOARDING_CONFIG.termsChannelId}> and run \`/begin-agreement @${opts.personLabel}\` in the bot-created thread`;
  const step2 = opts.channelAccessDone
    ? "✅  **2. Channel access** — PartnerStudio Access + Active Developer granted"
    : `${check(false)}  **2. Channel access** — unlocks automatically once the agreement is signed`;
  const step3 = opts.channelAccessDone
    ? `⏳  **3. Thread access** — run \`/add-here @${opts.personLabel}\` in each project thread they need`
    : `${check(false)}  **3. Thread access** — locked until channel access is granted`;

  return {
    embeds: [
      embed({
        title: `Onboarding · ${opts.personLabel}`,
        description: `**${opts.projectName}**${opts.role ? ` · ${opts.role}` : ""}\n​`,
        color: opts.channelAccessDone ? COLOR.green : COLOR.azure,
        fields: [
          { name: "​", value: step1 },
          { name: "​", value: step2 },
          { name: "​", value: step3 },
          { name: "​", value: "Roblox rank is still manual — remember to rank them in the group." },
        ],
      }),
    ],
    components: [
      actionRow(
        button({ id: `onb:refresh:${opts.onboardingId}`, label: "Refresh", style: 2, emoji: "🔄" }),
      ),
    ],
  };
}

export function onboardingAddMemberPromptPayload(input: {
  onboardingId: string;
  threadId: string;
}): Payload {
  return {
    flags: EPHEMERAL,
    embeds: [
      embed({
        title: "Add a member",
        description: `Search for the person to add to <#${input.threadId}>.`,
        color: COLOR.azure,
      }),
    ],
    components: [
      actionRow(
        userSelect({
          id: `onb:addmemberpick:${input.onboardingId}`,
          placeholder: "Search and select a Discord user...",
          minValues: 1,
          maxValues: 1,
        }),
      ),
    ],
  };
}

export function onboardingAddMemberSuccessPayload(input: {
  threadId: string;
  userId: string;
}): Payload {
  return {
    embeds: [
      embed({
        title: "Member added",
        description: `Added <@${input.userId}> to <#${input.threadId}>.`,
        color: COLOR.green,
      }),
    ],
    components: [],
    allowed_mentions: { users: [input.userId] },
  };
}

export function onboardingThreadWelcomePayload(input: {
  onboardingId: string;
  personId: string;
  personLabel: string;
  managerRoleId?: string;
  ownerRoleId?: string;
}): { welcome: Payload; mentions: Payload; controls: Payload } {
  const managerRoleId = input.managerRoleId ?? ONBOARDING_CONFIG.programManagerMentionRoleId;
  const ownerRoleId = input.ownerRoleId ?? ONBOARDING_CONFIG.ownerMentionRoleId;
  return {
    welcome: {
      embeds: [
        embed({
          title: "Welcome to the channel",
          description: `Welcome to the channel, <@${input.personId}>. Before we begin, please confirm which supported payment method you can use: **PayPal, Wise, crypto via Solana, or Robux through a Roblox Group**.`,
          color: COLOR.azure,
          fields: [
            {
              name: "Payment question (required)",
              value: "Do you have PayPal, Wise, a Solana wallet, or access to receive Robux through a Roblox Group? Reply with every option you can use.",
            },
          ],
        }),
      ],
      allowed_mentions: { users: [input.personId] },
    },
    mentions: {
      content: `<@&${managerRoleId}> <@&${ownerRoleId}>`,
      allowed_mentions: { roles: [managerRoleId, ownerRoleId] },
    },
    controls: {
      content: "Managers: use these controls to start the agreement or add another member.",
      components: [
        actionRow(
          button({ id: `onb:begin:${input.onboardingId}`, label: "Begin agreement", style: 3, emoji: "📝" }),
          button({ id: `onb:addmember:${input.onboardingId}`, label: "Add member", style: 1, emoji: "➕" }),
        ),
      ],
    },
  };
}

/* ----------------------------------------------------------- /begin-agreement */

export async function handleBeginAgreementCommand(i: RawInteraction): Promise<Payload> {
  if (!isManagerOrOwner(i)) {
    return ephemeral({ title: "Not a manager", description: "Only project managers or owners can start agreements.", color: COLOR.gold });
  }

  const person = userOption(i, "person");
  const threadId = i.channel_id ?? "";
  if (!person || !threadId) {
    return ephemeral({ title: "Run this in the agreement thread", description: "Use `/begin-agreement @person` inside the onboarding agreement thread.", color: COLOR.gold });
  }

  // The thread must live under the Terms channel.
  const thread = await getChannel(threadId);
  if (thread && thread.parent_id && thread.parent_id !== ONBOARDING_CONFIG.termsChannelId) {
    return ephemeral({
      title: "Wrong channel",
      description: `Run this inside a thread under <#${ONBOARDING_CONFIG.termsChannelId}>.`,
      color: COLOR.gold,
    });
  }

  await Promise.all([
    upsertDiscordUser(person.id, person.label),
    upsertDiscordUser(callerId(i), interactionUserLabel(i)),
  ]);

  const db = getDb();
  const [onboarding] = await db
    .select()
    .from(projectOnboardings)
    .where(and(eq(projectOnboardings.discordUserId, person.id), eq(projectOnboardings.status, "in_progress")))
    .orderBy(desc(projectOnboardings.createdAt))
    .limit(1);

  if (!onboarding) {
    return ephemeral({
      title: "No onboarding found",
      description: `Run \`/onboard @${person.label}\` first.`,
      color: COLOR.gold,
    });
  }

  await upsertDiscordUser(person.id, person.label);
  await addThreadMember(threadId, person.id);
  await renameThread(threadId, buildAgreementThreadName(person.label, null));

  // Upsert the agreement-thread row and link it to the onboarding.
  await db
    .insert(agreementThreads)
    .values({
      threadId,
      guildId: guildId(),
      discordUserId: person.id,
      projectId: onboarding.projectId,
      managerId: callerId(i),
      status: "collecting",
    })
    .onConflictDoUpdate({
      target: agreementThreads.threadId,
      set: {
        discordUserId: person.id,
        projectId: onboarding.projectId,
        managerId: callerId(i),
        status: "collecting",
        updatedAt: new Date(),
      },
    });

  await db
    .update(projectOnboardings)
    .set({ agreementThreadId: threadId, updatedAt: new Date() })
    .where(eq(projectOnboardings.id, onboarding.id));

  // Offer existing open budget lines or a fresh one.
  const roles = await db
    .select()
    .from(openRoles)
    .where(and(eq(openRoles.projectId, onboarding.projectId), eq(openRoles.status, "Open"), isNull(openRoles.filledByCommitmentId)));

  const options = [
    ...roles.slice(0, 24).map((r) => ({
      label: `${r.role} - reserved ${fmtUsd(Number(r.reservedUsd))}`.slice(0, 100),
      value: r.id,
      description: "Fill this pre-planned budget line",
    })),
    { label: "+ New budget line", value: "new", description: "No open role - create a fresh commitment" },
  ];

  if (roles.length === 0) {
    const project = await getProjectById(onboarding.projectId);
    return agreementReviewPromptPayload({
      onboardingId: onboarding.id,
      personLabel: person.label,
      projectName: project?.project.name ?? "project",
      line: "new",
      lineLabel: "New budget line",
    });
  }

  return {
    flags: EPHEMERAL,
    embeds: [
      embed({
        title: `Agreement - ${person.label}`,
        description: `Added <@${person.id}> to this thread.\nPick the budget line this hire fills, then enter the terms.`,
        color: COLOR.azure,
      }),
    ],
    components: [
      actionRow({
        type: 3,
        custom_id: `onb:agrline:${onboarding.id}`,
        placeholder: "Choose a budget item...",
        options,
      }),
    ],
  };
}

export async function handleBeginAgreementButton(onboardingId: string, threadId: string, actorId: string): Promise<Payload> {
  const db = getDb();
  const [onboarding] = await db.select().from(projectOnboardings).where(eq(projectOnboardings.id, onboardingId)).limit(1);
  if (!onboarding) {
    return ephemeral({ title: "No onboarding found", description: "That onboarding record no longer exists.", color: COLOR.gold });
  }

  const [hire] = await db.select().from(discordUsers).where(eq(discordUsers.id, onboarding.discordUserId)).limit(1);
  const personLabel = hire?.displayName ?? hire?.username ?? "hire";
  const personId = onboarding.discordUserId;

  await upsertDiscordUser(personId, personLabel);
  await addThreadMember(threadId, personId);
  await renameThread(threadId, buildAgreementThreadName(personLabel, null));

  await db
    .insert(agreementThreads)
    .values({
      threadId,
      guildId: guildId(),
      discordUserId: personId,
      projectId: onboarding.projectId,
      managerId: actorId,
      status: "collecting",
    })
    .onConflictDoUpdate({
      target: agreementThreads.threadId,
      set: {
        discordUserId: personId,
        projectId: onboarding.projectId,
        managerId: actorId,
        status: "collecting",
        updatedAt: new Date(),
      },
    });

  await db.update(projectOnboardings).set({ agreementThreadId: threadId, updatedAt: new Date() }).where(eq(projectOnboardings.id, onboarding.id));

  const roles = await db
    .select()
    .from(openRoles)
    .where(and(eq(openRoles.projectId, onboarding.projectId), eq(openRoles.status, "Open"), isNull(openRoles.filledByCommitmentId)));

  const options = [
    ...roles.slice(0, 24).map((r) => ({
      label: `${r.role} - reserved ${fmtUsd(Number(r.reservedUsd))}`.slice(0, 100),
      value: r.id,
      description: "Fill this pre-planned budget line",
    })),
    { label: "+ New budget line", value: "new", description: "No open role - create a fresh commitment" },
  ];

  if (roles.length === 0) {
    const project = await getProjectById(onboarding.projectId);
    return agreementReviewPromptPayload({
      onboardingId: onboarding.id,
      personLabel,
      projectName: project?.project.name ?? "project",
      line: "new",
      lineLabel: "New budget line",
    });
  }

  return {
    flags: EPHEMERAL,
    embeds: [
      embed({
        title: `Agreement - ${personLabel}`,
        description: `Added <@${personId}> to this thread.\nPick the budget line this hire fills, then enter the terms.`,
        color: COLOR.azure,
      }),
    ],
    components: [
      actionRow({
        type: 3,
        custom_id: `onb:agrline:${onboarding.id}`,
        placeholder: "Choose a budget item...",
        options,
      }),
    ],
  };
}

/* ------------------------------------------------------- budget line -> modal */

export async function buildAgreementTermsModal(
  customId: string,
  i: RawInteraction,
  opts?: { projectDueDate?: string | null },
) {
  const onboardingId = customId.split(":")[2] ?? "";
  const choice = customId.startsWith("onb:agrreview:")
    ? parseAgreementReviewChoice(customId.split(":").slice(3).join(":"))
    : parseAgreementReviewChoice(((i.data?.values ?? [])[0] ?? "new:r"));
  let projectDueDate = opts?.projectDueDate ?? null;
  if (projectDueDate == null && onboardingId) {
    const db = getDb();
    const [onboarding] = await db.select().from(projectOnboardings).where(eq(projectOnboardings.id, onboardingId)).limit(1);
    if (onboarding) {
      const project = await getProjectById(onboarding.projectId);
      projectDueDate = project?.project.targetDeadline ?? null;
    }
  }
  const deadlineField = agreementDeadlineField(projectDueDate);
  return {
    custom_id: `onb:agrterms:${onboardingId}:${choice.line}:${choice.reviewDefault}`,
    title: "Agreement terms",
    components: [
      {
        type: 1,
        components: [
          { type: 4, custom_id: "role", label: "Role", style: 1, required: true, max_length: 80, placeholder: "Scripter, Builder, UI Designer…" },
        ],
      },
      {
        type: 1,
        components: [
          { type: 4, custom_id: "amount", label: "Payment amount", style: 1, required: true, max_length: 24, placeholder: "400 or 1,250.00" },
        ],
      },
      {
        type: 1,
        components: [
          { type: 4, custom_id: "currency", label: "Payment currency (USD or Robux)", style: 1, required: true, max_length: 5, placeholder: "USD or Robux" },
        ],
      },
      {
        type: 1,
        components: [
          { type: 4, custom_id: "due_date", label: deadlineField.label, style: 1, required: true, min_length: 10, max_length: 10, placeholder: deadlineField.placeholder },
        ],
      },
      {
        type: 1,
        components: [
          { type: 4, custom_id: "notes", label: "Details / scope", style: 2, required: false, max_length: 500, placeholder: "Optional scope, milestones, or notes" },
        ],
      },
    ],
  };
}

export async function handleAgreementTermsSubmit(i: RawInteraction): Promise<Payload> {
  const parts = (i.data?.custom_id ?? "").split(":");
  const onboardingId = parts[2] ?? "";
  const line = parts[3] ?? "new";
  const reviewDefault = parts[4] === "review_done" ? "review_done" : "needs_review";
  const threadId = i.channel_id ?? "";

  const role = modalValue(i, "role");
  const amount = parseUsd(modalValue(i, "amount"));
  const currency = normalizePaymentCurrency(modalValue(i, "currency"));
  const dueDate = parseDate(modalValue(i, "due_date"));
  const notes = modalValue(i, "notes") || null;

  if (!role || !amount || !dueDate) {
    return ephemeral({
      title: "Check the terms",
      description: "Role, a positive amount, a payment currency (USD or Robux), and a valid YYYY-MM-DD deadline are all required.",
      color: COLOR.gold,
    });
  }

  const db = getDb();
  const [onboarding] = await db.select().from(projectOnboardings).where(eq(projectOnboardings.id, onboardingId)).limit(1);
  if (!onboarding) {
    return ephemeral({ title: "Onboarding missing", description: "That onboarding record no longer exists.", color: COLOR.danger });
  }

  const openRoleId = line !== "new" ? line : null;

  await db
    .update(agreementThreads)
    .set({
      managerId: callerId(i),
      openRoleId,
      proposedRole: role,
      proposedAmountUsd: amount.toFixed(2),
      proposedCurrency: currency,
      proposedDueDate: dueDate,
      notes: notes ?? undefined,
      status: "awaiting_signoff",
      evidence: { reviewDefault },
      hireAgreedAt: null,
      managerAgreedAt: null,
      ownerAgreedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(agreementThreads.threadId, threadId));

  await db
    .update(projectOnboardings)
    .set({ role, updatedAt: new Date() })
    .where(eq(projectOnboardings.id, onboardingId));

  const hireLabel = await loadHireLabel(onboarding.discordUserId);
  await renameThread(threadId, buildAgreementThreadName(hireLabel, role));

  const project = await getProjectById(onboarding.projectId);
  const signoff = signoffPayload({
    onboardingId,
    personId: onboarding.discordUserId,
    projectName: project?.project.name ?? "project",
    role,
    amount,
    currency,
    dueDate,
    notes,
    hireAgreed: false,
    managerAgreed: false,
    ownerAgreed: false,
    finalized: false,
  });

  const messageId = await postChannelMessage(threadId, {
    content: `<@${onboarding.discordUserId}>`,
    embeds: signoff.embeds,
    components: signoff.components,
    allowed_mentions: { users: [onboarding.discordUserId] },
  });

  if (messageId) {
    await db.update(agreementThreads).set({ signoffMessageId: messageId, updatedAt: new Date() }).where(eq(agreementThreads.threadId, threadId));
  }

  return ephemeral({
    title: "Sign-off posted",
    description: "Everyone can now review the terms above. The agreement finalizes once the hire, a manager and an owner have all signed.",
    color: COLOR.green,
  });
}

function signoffPayload(opts: {
  onboardingId: string;
  personId: string;
  projectName: string;
  role: string;
  amount: number;
  currency: string;
  dueDate: string;
  notes: string | null;
  hireAgreed: boolean;
  managerAgreed: boolean;
  ownerAgreed: boolean;
  finalized: boolean;
}): Payload {
  const mark = (ok: boolean) => (ok ? "✅" : "⬜");
  const fields = [
    { name: "Role", value: opts.role, inline: true },
    { name: "Payment", value: fmtPayment(opts.amount, opts.currency), inline: true },
    { name: "Deadline", value: opts.dueDate, inline: true },
    { name: "Payout method", value: `Hire must be able to receive payment through ${paymentRoute(opts.currency)}.`, inline: false },
  ];
  if (opts.notes) fields.push({ name: "Details", value: opts.notes.slice(0, 1024), inline: false });
  fields.push({
    name: "Sign-off",
    value: [
      `${mark(opts.hireAgreed)} Hire — <@${opts.personId}>`,
      `${mark(opts.managerAgreed)} Manager`,
      `${mark(opts.ownerAgreed)} Owner`,
    ].join("\n"),
    inline: false,
  });

  return {
    embeds: [
      embed({
        title: opts.finalized ? "✅  Agreement finalized" : "🤝  Agreement — needs three sign-offs",
        description: opts.finalized
          ? `**${opts.projectName}** · all parties agreed. Access is being granted.`
          : `**${opts.projectName}** · review the terms, then press your button below.`,
        color: opts.finalized ? COLOR.green : COLOR.gold,
        fields,
      }),
    ],
    components: opts.finalized
      ? []
      : [
          actionRow(
            button({ id: `onb:sign:hire:${opts.onboardingId}`, label: "I agree (Hire)", style: opts.hireAgreed ? 3 : 1, emoji: "🙋", disabled: opts.hireAgreed }),
            button({ id: `onb:sign:manager:${opts.onboardingId}`, label: "Approve (Manager)", style: opts.managerAgreed ? 3 : 2, emoji: "🧑‍💼", disabled: opts.managerAgreed }),
            button({ id: `onb:sign:owner:${opts.onboardingId}`, label: "Approve (Owner)", style: opts.ownerAgreed ? 3 : 2, emoji: "👑", disabled: opts.ownerAgreed }),
          ),
        ],
  };
}

/* ------------------------------------------------------------- sign-off flow */

type SignoffContext = {
  onboarding: typeof projectOnboardings.$inferSelect;
  agreement: typeof agreementThreads.$inferSelect;
};

async function loadSignoffContext(onboardingId: string): Promise<SignoffContext | null> {
  const db = getDb();
  const [onboarding] = await db.select().from(projectOnboardings).where(eq(projectOnboardings.id, onboardingId)).limit(1);
  if (!onboarding) return null;
  const threadId = onboarding.agreementThreadId ?? (await findLatestAgreementThreadIdForOnboarding(onboarding));
  if (!threadId) return null;
  const [agreement] = await db.select().from(agreementThreads).where(eq(agreementThreads.threadId, threadId)).limit(1);
  if (!agreement) return null;
  return { onboarding, agreement };
}

/** Synchronous-ish auth for a sign-off / refresh button click. */
export async function authorizeOnboardingComponent(
  customId: string,
  i: RawInteraction,
): Promise<{ ok: true } | { ok: false; payload: Payload }> {
  const parts = customId.split(":");
  const kind = parts[1] ?? "";

  if (kind === "refresh") {
    if (!isManagerOrOwner(i)) {
      return { ok: false, payload: ephemeral({ title: "Not allowed", description: "Only managers or owners can refresh onboarding panels.", color: COLOR.gold }) };
    }
    return { ok: true };
  }

  if (kind === "begin") {
    if (!isManagerOrOwner(i)) {
      return { ok: false, payload: ephemeral({ title: "Not allowed", description: "Only managers or owners can begin agreements.", color: COLOR.gold }) };
    }
    return { ok: true };
  }

  if (kind === "project" || kind === "projectpage") {
    if (!isManagerOrOwner(i)) {
      return { ok: false, payload: ephemeral({ title: "Not allowed", description: "Only managers or owners can start onboarding.", color: COLOR.gold }) };
    }
    if (callerId(i) !== (parts[2] ?? "")) {
      return { ok: false, payload: ephemeral({ title: "Not your panel", description: "Run `/onboard` yourself to open your own project picker.", color: COLOR.gold }) };
    }
    return { ok: true };
  }

  if (kind === "agrline" || kind === "agrreview") {
    if (!isManagerOrOwner(i)) {
      return { ok: false, payload: ephemeral({ title: "Not allowed", description: "Only managers or owners can set up agreement terms.", color: COLOR.gold }) };
    }
    return { ok: true };
  }

  if (kind === "addmember" || kind === "addmemberpick") return { ok: true };

  if (kind === "sign") {
    const who = parts[2] ?? "";
    const onboardingId = parts[3] ?? "";
    const ctx = await loadSignoffContext(onboardingId);
    if (!ctx) {
      return { ok: false, payload: ephemeral({ title: "Expired", description: "This agreement is no longer active.", color: COLOR.gold }) };
    }
    if (who === "hire") {
      if (callerId(i) !== ctx.onboarding.discordUserId) {
        return { ok: false, payload: ephemeral({ title: "Not your button", description: "Only the person being hired can press this.", color: COLOR.gold }) };
      }
    } else if (who === "manager") {
      if (!isManagerOrOwner(i)) {
        return { ok: false, payload: ephemeral({ title: "Managers only", description: "Only a project manager or owner can approve here.", color: COLOR.gold }) };
      }
    } else if (who === "owner") {
      if (!isOwner(i)) {
        return { ok: false, payload: ephemeral({ title: "Owners only", description: "Only an owner can give final approval.", color: COLOR.gold }) };
      }
    }
    return { ok: true };
  }

  return { ok: false, payload: ephemeral({ title: "Unknown action", description: "That button is not recognized.", color: COLOR.danger }) };
}

/** Runs after a deferred (type 6) ack; returns the new source-message payload. */
export async function runOnboardingComponent(customId: string, i?: RawInteraction): Promise<Payload> {
  const parts = customId.split(":");
  const kind = parts[1] ?? "";

  if (kind === "refresh") {
    return refreshPanelPayload(parts[2] ?? "");
  }

  if (kind === "begin") {
    const onboardingId = parts[2] ?? "";
    const ctx = await loadSignoffContext(onboardingId);
    if (!ctx) {
      return ephemeral({ title: "Expired", description: "This onboarding thread is no longer active.", color: COLOR.gold });
    }
    return handleBeginAgreementButton(onboardingId, ctx.agreement.threadId, callerId(i ?? ({} as RawInteraction)));
  }

  if (kind === "projectpage") {
    const callerUserId = parts[2] ?? "";
    const personId = parts[3] ?? "";
    const page = Number(parts[4] ?? "0");
    return onboardingProjectPickerPayload({
      callerUserId,
      personId,
      personLabel: await loadHireLabel(personId),
      page: Number.isFinite(page) ? page : 0,
    });
  }

  if (kind === "project") {
    const managerId = parts[2] ?? "";
    const personId = parts[3] ?? "";
    const projectId = i?.data?.values?.[0] ?? "";
    if (!projectId) {
      return ephemeral({ title: "No project selected", description: "Pick an active project from the dropdown.", color: COLOR.gold });
    }
    return createOnboardingRecord({
      personId,
      personLabel: await loadHireLabel(personId),
      projectId,
      managerId,
      managerLabel: i ? interactionUserLabel(i) : `user ${managerId}`,
      role: null,
    });
  }

  if (kind === "addmember") {
    const onboardingId = parts[2] ?? "";
    const ctx = await loadSignoffContext(onboardingId);
    if (!ctx) {
      return ephemeral({ title: "Expired", description: "This onboarding thread is no longer active.", color: COLOR.gold });
    }
    return onboardingAddMemberPromptPayload({
      onboardingId,
      threadId: ctx.agreement.threadId,
    });
  }

  if (kind === "addmemberpick") {
    const onboardingId = parts[2] ?? "";
    const ctx = await loadSignoffContext(onboardingId);
    const selectedId = i?.data?.values?.[0] ?? "";
    if (!ctx) {
      return ephemeral({ title: "Expired", description: "This onboarding thread is no longer active.", color: COLOR.gold });
    }
    if (!selectedId) {
      return ephemeral({ title: "No user selected", description: "Pick a person to add to the thread.", color: COLOR.gold });
    }
    const callerCanAddAnyone = !!i && isManagerOrOwner(i);
    const guildMember = await getGuildMember(selectedId);
    const selectedRoles = guildMember?.roles ?? [];
    if (!callerCanAddAnyone && !selectedRoles.some(isManagerRoleId)) {
      return ephemeral({
        title: "Not a manager",
        description: "You can only add project managers, program managers, or owners to this thread.",
        color: COLOR.gold,
      });
    }
    const resolvedUser = i?.data?.resolved?.users?.[selectedId];
    const resolvedMember = i?.data?.resolved?.members?.[selectedId];
    const label = resolvedMember?.nick ?? resolvedUser?.global_name ?? resolvedUser?.username ?? `user ${selectedId}`;
    await upsertDiscordUser(selectedId, label);
    const ok = await addThreadMember(ctx.agreement.threadId, selectedId);
    if (!ok) {
      return ephemeral({
        title: "Couldn't add them",
        description: "Discord rejected the add. Check the bot's permissions on the agreement thread.",
        color: COLOR.danger,
      });
    }
    return onboardingAddMemberSuccessPayload({ threadId: ctx.agreement.threadId, userId: selectedId });
  }

  if (kind === "agrline") {
    const onboardingId = parts[2] ?? "";
    const line = i?.data?.values?.[0] ?? "new";
    const ctx = await loadSignoffContext(onboardingId);
    if (!ctx) {
      return ephemeral({ title: "Expired", description: "This agreement is no longer active.", color: COLOR.gold });
    }
    const project = await getProjectById(ctx.onboarding.projectId);
    const lineLabel =
      line === "new"
        ? "New budget line"
        : (await getOpenRoleLabel(line)) ?? "Open budget item";
    return agreementReviewPromptPayload({
      onboardingId,
      personLabel: await loadHireLabel(ctx.onboarding.discordUserId),
      projectName: project?.project.name ?? "project",
      line,
      lineLabel,
    });
  }

  // sign
  const who = parts[2] ?? "";
  const onboardingId = parts[3] ?? "";
  const ctx = await loadSignoffContext(onboardingId);
  if (!ctx) {
    return { embeds: [embed({ title: "Expired", description: "This agreement is no longer active.", color: COLOR.gold })] };
  }

  const db = getDb();
  const now = new Date();
  const patch: Partial<typeof agreementThreads.$inferSelect> = {};
  if (who === "hire") patch.hireAgreedAt = now;
  if (who === "manager") patch.managerAgreedAt = now;
  if (who === "owner") patch.ownerAgreedAt = now;
  await db.update(agreementThreads).set({ ...patch, updatedAt: now }).where(eq(agreementThreads.threadId, ctx.agreement.threadId));

  const hireAgreed = who === "hire" || !!ctx.agreement.hireAgreedAt;
  const managerAgreed = who === "manager" || !!ctx.agreement.managerAgreedAt;
  const ownerAgreed = who === "owner" || !!ctx.agreement.ownerAgreedAt;

  const project = await getProjectById(ctx.onboarding.projectId);
  const base = {
    onboardingId,
    personId: ctx.onboarding.discordUserId,
    projectName: project?.project.name ?? "project",
    role: ctx.agreement.proposedRole ?? ctx.onboarding.role ?? "Developer",
    amount: Number(ctx.agreement.proposedAmountUsd ?? 0),
    currency: normalizePaymentCurrency(ctx.agreement.proposedCurrency),
    dueDate: ctx.agreement.proposedDueDate ?? "",
    notes: ctx.agreement.notes ?? null,
    hireAgreed,
    managerAgreed,
    ownerAgreed,
  };

  if (hireAgreed && managerAgreed && ownerAgreed) {
    await finalizeAgreement({ ...ctx, agreement: { ...ctx.agreement, ...patch } });
    return signoffPayload({ ...base, finalized: true });
  }

  return signoffPayload({ ...base, finalized: false });
}

async function refreshPanelPayload(onboardingId: string): Promise<Payload> {
  const db = getDb();
  const [onboarding] = await db.select().from(projectOnboardings).where(eq(projectOnboardings.id, onboardingId)).limit(1);
  if (!onboarding) {
    return { embeds: [embed({ title: "Gone", description: "This onboarding was removed.", color: COLOR.gold })] };
  }
  const project = await getProjectById(onboarding.projectId);
  const [hire] = await db.select().from(discordUsers).where(eq(discordUsers.id, onboarding.discordUserId)).limit(1);
  const threadId = onboarding.agreementThreadId ?? (await findLatestAgreementThreadIdForOnboarding(onboarding));
  let agreementDone = false;
  if (threadId) {
    const [agreement] = await db.select().from(agreementThreads).where(eq(agreementThreads.threadId, threadId)).limit(1);
    agreementDone = !!(agreement?.hireAgreedAt && agreement?.managerAgreedAt && agreement?.ownerAgreedAt);
  }
  return onboardingLogPanelMessage({
    managerId: onboarding.managerId,
    panel: onboardingPanelPayload({
      onboardingId,
      personId: onboarding.discordUserId,
      personLabel: hire?.displayName ?? hire?.username ?? "hire",
      projectName: project?.project.name ?? "project",
      role: onboarding.role,
      agreementDone,
      channelAccessDone: !!onboarding.channelAccessGrantedAt,
      agreementThreadId: threadId,
    }),
  });
}

/* ------------------------------------------------------------- finalization */

async function finalizeAgreement(ctx: SignoffContext): Promise<void> {
  const db = getDb();
  const { onboarding, agreement } = ctx;

  // Guard against double-finalize.
  if (onboarding.channelAccessGrantedAt) return;

  const [hire] = await db.select().from(discordUsers).where(eq(discordUsers.id, onboarding.discordUserId)).limit(1);
  const personName = hire?.displayName ?? hire?.username ?? `user ${onboarding.discordUserId}`;
  const roleLabel = agreement.proposedRole ?? onboarding.role ?? "Developer";
  const personLabel = composeDiscordCommitmentLabel({
    type: "person_hire",
    person: personName,
    position: roleLabel,
  });
  const amount = Number(agreement.proposedAmountUsd ?? 0);
  const currency = normalizePaymentCurrency(agreement.proposedCurrency);
  const project = await getProjectById(onboarding.projectId);
  const reviewDefault = agreement.evidence?.reviewDefault === "review_done" ? "review_done" : "needs_review";

  // 1. Create the commitment (owner already approved -> no review needed).
  const publicCode = await nextCommitmentPublicCode();
  const [commitment] = await db
    .insert(commitments)
    .values({
      projectId: onboarding.projectId,
      personLabel,
      amount: amount.toFixed(2),
      currency,
      dueDate: agreement.proposedDueDate ?? null,
      status: "APPROVED",
      publicCode,
      agreementNeedsReview: reviewDefault !== "review_done",
      notes: agreement.notes ?? null,
    })
    .returning({ id: commitments.id });

  // 2. Consume the open role if one was chosen.
  if (agreement.openRoleId) {
    await db
      .update(openRoles)
      .set({ status: "Filled", filledByCommitmentId: commitment.id, updatedAt: new Date() })
      .where(eq(openRoles.id, agreement.openRoleId));
  }

  // 3. Record the project membership.
  await db
    .insert(developerProjectMemberships)
    .values({
      discordUserId: onboarding.discordUserId,
      projectId: onboarding.projectId,
      detectedSource: "onboarding",
      linkedCommitmentId: commitment.id,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: [developerProjectMemberships.discordUserId, developerProjectMemberships.projectId],
      set: { isActive: true, linkedCommitmentId: commitment.id, detectedSource: "onboarding", updatedAt: new Date() },
    });

  // 4. Grant channel access roles.
  const gotGmg = await grantRole(onboarding.discordUserId, ONBOARDING_CONFIG.gmgAccessRoleId);
  await grantRole(onboarding.discordUserId, ONBOARDING_CONFIG.activeDeveloperRoleId);

  // 5. Advance the onboarding + agreement state.
  const now = new Date();
  await db
    .update(agreementThreads)
    .set({ status: "finalized", linkedCommitmentId: commitment.id, lastAgreementPostAt: now, updatedAt: now })
    .where(eq(agreementThreads.threadId, agreement.threadId));
  await db
    .update(projectOnboardings)
    .set({ channelAccessGrantedAt: now, status: "active", updatedAt: now })
    .where(eq(projectOnboardings.id, onboarding.id));

  // 6. Update the manager-facing panel.
  if (onboarding.panelChannelId && onboarding.panelMessageId) {
    const panel = onboardingLogPanelMessage({
      managerId: onboarding.managerId,
      panel: onboardingPanelPayload({
        onboardingId: onboarding.id,
        personId: onboarding.discordUserId,
        personLabel,
        projectName: project?.project.name ?? "project",
        role: agreement.proposedRole ?? onboarding.role,
        agreementDone: true,
        channelAccessDone: true,
      }),
    });
    await editChannelMessage(onboarding.panelChannelId, onboarding.panelMessageId, {
      content: panel.content,
      allowed_mentions: panel.allowed_mentions,
      embeds: panel.embeds,
      components: panel.components,
    });
  }

  // 7. Post the rules for the hire in the agreement thread.
  await postChannelMessage(agreement.threadId, {
    content: `<@${onboarding.discordUserId}>`,
    embeds: [rulesEmbed(personLabel)],
    allowed_mentions: { users: [onboarding.discordUserId] },
  });

  // 8. Logs.
  const summary = `**${personLabel}** hired for **${project?.project.name ?? "project"}** as **${agreement.proposedRole ?? onboarding.role ?? "Developer"}** — ${fmtUsd(amount)}, due ${agreement.proposedDueDate ?? "n/a"}.`;
  await postLog(ONBOARDING_CONFIG.ownerLogChannelId, embed({
    title: "✅  Agreement finalized",
    description: `${summary}\nCommitment \`${publicCode}\` created${agreement.openRoleId ? " (filled an open role)" : ""}. PartnerStudio Access ${gotGmg ? "granted" : "grant failed — check bot perms"}.`,
    color: COLOR.green,
  }));
}

function rulesEmbed(personLabel: string): Embed {
  return embed({
    title: "📜  Welcome — please read the studio rules",
    description: `Welcome aboard, ${personLabel}! Before you start, a few ground rules:`,
    color: COLOR.forest,
    fields: [
      { name: "1. Keep work in your project threads", value: "Do development inside the threads you're added to. Ask a manager if you need access to another." },
      { name: "2. Respect the agreement", value: "Payment and deadline are set in the agreement above. Raise scope changes with your manager before doing extra work." },
      { name: "3. Communicate", value: "Post progress and blockers in your project channel. If you'll miss a deadline, say so early." },
      { name: "4. Confidentiality", value: "Don't share unreleased game content, assets, or internal discussion outside the studio." },
      { name: "5. Be professional", value: "Treat everyone with respect. Harassment or leaking gets you removed." },
    ],
  });
}

/* -------------------------------------------------------- /add-here /remove-here */

export function isAllowedThreadAccessTarget(input: {
  threadParentId: string | null | undefined;
  parentParentId: string | null | undefined;
}): boolean {
  return (
    input.parentParentId === ONBOARDING_CONFIG.gmgCategoryId ||
    input.threadParentId === ONBOARDING_CONFIG.termsChannelId ||
    input.threadParentId === ONBOARDING_CONFIG.createPrivateChannelId
  );
}

async function threadAccessTargetOk(threadId: string): Promise<boolean> {
  const thread = await getChannel(threadId);
  if (!thread?.parent_id) return false;
  // thread.parent_id is the text channel; that channel's parent_id is the category.
  const parent = await getChannel(thread.parent_id);
  return isAllowedThreadAccessTarget({
    threadParentId: thread.parent_id,
    parentParentId: parent?.parent_id,
  });
}

export async function handleAddHereCommand(i: RawInteraction): Promise<Payload> {
  if (!isManagerOrOwner(i)) {
    return ephemeral({ title: "Not a manager", description: "Only managers or owners can add people to threads.", color: COLOR.gold });
  }
  const person = userOption(i, "person");
  const threadId = i.channel_id ?? "";
  if (!person || !threadId) {
    return ephemeral({ title: "Run this in a thread", description: "Use `/add-here @person` inside a project, agreement, or create-private thread.", color: COLOR.gold });
  }
  if (!(await threadAccessTargetOk(threadId))) {
    return ephemeral({
      title: "Not an allowed thread",
      description: `This only works in project threads under the PartnerStudio category, agreement threads under <#${ONBOARDING_CONFIG.termsChannelId}>, or threads under <#${ONBOARDING_CONFIG.createPrivateChannelId}>.`,
      color: COLOR.gold,
    });
  }
  const ok = await addThreadMember(threadId, person.id);
  if (!ok) {
    return ephemeral({ title: "Couldn't add them", description: "Discord rejected the add. Check the bot's permissions on this thread.", color: COLOR.danger });
  }
  return ephemeral({ title: "Added", description: `<@${person.id}> now has access to this thread.`, color: COLOR.green });
}

export async function handleRemoveHereCommand(i: RawInteraction): Promise<Payload> {
  if (!isManagerOrOwner(i)) {
    return ephemeral({ title: "Not a manager", description: "Only managers or owners can remove people from threads.", color: COLOR.gold });
  }
  const person = userOption(i, "person");
  const threadId = i.channel_id ?? "";
  if (!person || !threadId) {
    return ephemeral({ title: "Run this in a thread", description: "Use `/remove-here @person` inside an allowed thread.", color: COLOR.gold });
  }
  if (!(await threadAccessTargetOk(threadId))) {
    return ephemeral({
      title: "Not an allowed thread",
      description: `This only works in project threads under the PartnerStudio category, agreement threads under <#${ONBOARDING_CONFIG.termsChannelId}>, or threads under <#${ONBOARDING_CONFIG.createPrivateChannelId}>.`,
      color: COLOR.gold,
    });
  }
  const ok = await removeThreadMember(threadId, person.id);
  if (!ok) {
    return ephemeral({ title: "Couldn't remove them", description: "Discord rejected the removal. Check the bot's permissions on this thread.", color: COLOR.danger });
  }
  return ephemeral({ title: "Removed", description: `<@${person.id}> no longer has access to this thread.`, color: COLOR.green });
}

/* ------------------------------------------------------------------- routing */

export async function handleOnboardingCommand(name: string, i: RawInteraction): Promise<Payload> {
  switch (name) {
    case "onboard":
      return handleOnboardCommand(i);
    case "begin-agreement":
      return handleBeginAgreementCommand(i);
    case "add-here":
      return handleAddHereCommand(i);
    case "remove-here":
      return handleRemoveHereCommand(i);
    default:
      return ephemeral({ title: "Unknown command", description: "That onboarding command is not recognized.", color: COLOR.danger });
  }
}

async function postLog(channelId: string, e: Embed): Promise<void> {
  await postChannelMessage(channelId, { embeds: [e] });
}

export const APPLICATION_THREADS_CHANNEL_ID = "1458395028568277022";

export const APPLICATION_DECLINE_MESSAGE = `Hello,

Thank you for taking the time to apply to join our team.

After carefully reviewing your application, we have decided not to move forward with it at this time. This decision does not reflect your potential, but rather our current needs and the specific profiles we are looking for.

We encourage you to continue improving your skills and feel free to apply again in the future.

Thank you again for your interest in the project, and we wish you the best moving forward.

- ForestlyGames Hiring Team`;

const DISCORD_API = "https://discord.com/api/v10";
const GILBERT_BOT_ID = "1325579039888511056";
const ACCEPT_MARKER = "\u2705";
const DECLINE_MARKER = "\u274c";
const BLUE_MARKER = "\ud83d\udd35";
const TIER_1_MARKER = "\ud83d\udc8e";
const TIER_2_MARKER = "\u2b50";
const TIER_3_MARKER = "\ud83d\udfe0";
const QUEUE_MARKER = "\ud83d\udcc1";
const APPLICANT_ROLE_IDS = new Set(["1456524665370710159", "1475079845934272624"]);
export const APPLICATION_REVIEWER_ROLE_IDS = new Set([
  "1520203769315463361",
  "1510283500765446294",
  "1458398607664349322",
  "1458806178078265346",
]);

type ApplicationCommandOption = {
  name: string;
  description: string;
  type: number;
  required?: boolean;
  min_length?: number;
  max_length?: number;
  min_value?: number;
  max_value?: number;
  options?: ApplicationCommandOption[];
};

type ApplicationCommand = {
  name: string;
  description: string;
  type: number;
  default_member_permissions?: string;
  options?: ApplicationCommandOption[];
};

export type ApplicationThreadStatus = "renamed" | "accepted" | "declined";
export type ApplicationTier = 1 | 2 | 3;
export type ApplicationAction = "rename" | "accept" | "decline" | "queue" | "rate" | "tier" | "review";

type DiscordUser = {
  id: string;
  username?: string;
  global_name?: string | null;
  bot?: boolean;
};

type DiscordMember = {
  nick?: string | null;
  user?: DiscordUser;
  roles?: string[];
};

type DiscordMessage = {
  id: string;
  author?: DiscordUser;
  member?: DiscordMember;
  mentions?: DiscordUser[];
  embeds?: Array<{
    title?: string;
    description?: string;
    fields?: Array<{ name?: string; value?: string; inline?: boolean }>;
  }>;
  timestamp?: string;
};

type DiscordChannel = {
  id: string;
  guild_id?: string;
  type: number;
  name?: string;
  owner_id?: string | null;
  parent_id?: string | null;
  thread_metadata?: { archived?: boolean; locked?: boolean; archive_timestamp?: string };
};

type DiscordThreadList = {
  threads?: DiscordChannel[];
  has_more?: boolean;
};

type RequestOptions = {
  token: string;
  guildId?: string;
  fetcher?: typeof fetch;
};

type JoinApplicationThreadsOptions = RequestOptions & {
  includeArchived?: boolean;
  onProgress?: (progress: { scanned: number; attempted: number; joined: number; failed: number }) => void;
};

type AddUserToOpenThreadsOptions = RequestOptions & {
  onProgress?: (progress: { scanned: number; attempted: number; added: number; failed: number }) => void;
};

type RemoveUserFromThreadsOptions = RequestOptions & {
  includeArchived?: boolean;
  onProgress?: (progress: { scanned: number; attempted: number; removed: number; failed: number }) => void;
};

export const applicationCommands: ApplicationCommand[] = [
  {
    name: "rename",
    description: "Rename this application thread",
    type: 1,
    options: [
      {
        name: "role",
        description: "Optional role, such as Scripter. If omitted, I try the Gilbert form and current thread name.",
        type: 3,
        required: false,
        min_length: 1,
        max_length: 60,
      },
    ],
  },
  {
    name: "rn",
    description: "Short alias for /rename",
    type: 1,
    options: [
      {
        name: "role",
        description: "Optional role, such as Scripter. If omitted, I try the Gilbert form and current thread name.",
        type: 3,
        required: false,
        min_length: 1,
        max_length: 60,
      },
    ],
  },
  {
    name: "decline",
    description: "Send the decline message and rename this thread without closing it",
    type: 1,
    options: [
      {
        name: "role",
        description: "Optional role, such as Scripter. If omitted, I try the Gilbert form and current thread name.",
        type: 3,
        required: false,
        min_length: 1,
        max_length: 60,
      },
    ],
  },
  {
    name: "accept",
    description: "Mark this application thread as accepted",
    type: 1,
  },
  {
    name: "queue",
    description: "Mark this application thread as queued with a folder icon",
    type: 1,
  },
  {
    name: "rate",
    description: "Rate this applicant from 1 to 10",
    type: 1,
    options: [
      {
        name: "score",
        description: "Rating from 1 to 10",
        type: 4,
        required: true,
        min_value: 1,
        max_value: 10,
      },
    ],
  },
  {
    name: "tier",
    description: "Set this applicant tier",
    type: 1,
    options: [
      {
        name: "tier",
        description: "Tier from 1 to 3",
        type: 4,
        required: true,
        min_value: 1,
        max_value: 3,
      },
    ],
  },
  {
    name: "review",
    description: "Set both tier and rating for this applicant",
    type: 1,
    options: [
      {
        name: "tier",
        description: "Tier from 1 to 3",
        type: 4,
        required: true,
        min_value: 1,
        max_value: 3,
      },
      {
        name: "score",
        description: "Rating from 1 to 10",
        type: 4,
        required: true,
        min_value: 1,
        max_value: 10,
      },
    ],
  },
  {
    name: "panel",
    description: "Show application review buttons for this thread",
    type: 1,
  },
  {
    name: "join_threads",
    description: "Join application threads in the configured channel",
    type: 1,
    options: [
      {
        name: "include_archived",
        description: "Also attempt archived threads. Best for terminal runs; may be slow in Discord.",
        type: 5,
        required: false,
      },
    ],
  },
  {
    name: "add_to_open_threads",
    description: "Add a user to all open application threads",
    type: 1,
    options: [
      {
        name: "user",
        description: "User to add to every open application thread",
        type: 6,
        required: true,
      },
    ],
  },
  {
    name: "remove_from_threads",
    description: "Remove a user from application threads",
    type: 1,
    options: [
      {
        name: "user",
        description: "User to remove from application threads",
        type: 6,
        required: true,
      },
      {
        name: "include_archived",
        description: "Also attempt archived threads. Defaults to true.",
        type: 5,
        required: false,
      },
    ],
  },
];

export function slugTicketPart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 80);
}

export function slugApplicantName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 80);
}

export function buildApplicationThreadName(input: {
  status: ApplicationThreadStatus;
  displayName: string;
  role?: string | null;
  tier?: number | null;
  rating?: number | null;
  queued?: boolean;
}): string {
  const tier = normalizeTier(input.tier);
  const rating = normalizeRating(input.rating);
  const prefix = input.status === "declined" ? DECLINE_MARKER : input.status === "accepted" ? ACCEPT_MARKER : tierEmoji(tier) ?? BLUE_MARKER;
  const displayName = slugApplicantName(input.displayName) || "applicant";
  const role = input.role ? slugTicketPart(input.role) : "";
  const reviewParts = [tier ? `t${tier}` : "", rating ? `r${rating}` : ""].filter(Boolean);
  const body = [...(input.queued ? [QUEUE_MARKER] : []), ...reviewParts, displayName, ...(role ? [role] : [])].join("-");
  return `${prefix ? `${prefix}-` : ""}${body}`.slice(0, 100);
}

export function inferRoleFromThreadName(threadName: string | undefined, displayName: string): string | null {
  const review = parseReviewFromThreadName(threadName, displayName);
  if (review.role) return review.role;

  const normalizedName = stripQueueMarker(stripThreadPrefix(threadName ?? ""));
  const lowerName = stripReviewTokens(normalizedName).toLowerCase();
  const applicantSlugs = [slugApplicantName(displayName), slugTicketPart(displayName)].filter(Boolean);
  const matchedApplicantSlug = applicantSlugs.find((slug) => lowerName.startsWith(`${slug}-`));
  const roleCandidate = matchedApplicantSlug ? lowerName.slice(matchedApplicantSlug.length + 1) : lowerName.split("-").slice(1).join("-");
  const role = slugTicketPart(roleCandidate);

  if (!role || /^\d+$/.test(role)) return null;
  return role;
}

export function inferDisplayNameFromThreadName(threadName: string | undefined): string | null {
  const trimmed = (threadName ?? "").trim();
  const withoutPrefix = stripThreadPrefix(trimmed);
  const normalizedName = stripReviewTokens(stripQueueMarker(withoutPrefix));
  if (withoutPrefix === trimmed && normalizedName === withoutPrefix) return null;

  const parts = normalizedName.split("-").filter(Boolean);
  if (parts.length < 1) return null;

  const candidate = slugApplicantName(parts[0] ?? "");
  return candidate || null;
}

export function extractRoleFromApplicationEmbeds(messages: DiscordMessage[]): string | null {
  const gilbertMessages = messages
    .filter((message) => message.author?.id === GILBERT_BOT_ID)
    .sort((a, b) => String(a.timestamp ?? a.id).localeCompare(String(b.timestamp ?? b.id)));

  for (const message of gilbertMessages) {
    for (const embed of message.embeds ?? []) {
      for (const field of embed.fields ?? []) {
        if (!isApplicationRoleField(field.name ?? "")) continue;

        const role = cleanApplicationRoleValue(field.value ?? "");
        if (role) return role;
      }
    }
  }

  return null;
}

export function parseReviewFromThreadName(threadName: string | undefined, displayName: string): {
  tier: ApplicationTier | null;
  rating: number | null;
  role: string | null;
} {
  const normalizedName = stripQueueMarker(stripThreadPrefix(threadName ?? ""));
  const parts = normalizedName.split("-").filter(Boolean);
  let tier: ApplicationTier | null = null;
  let rating: number | null = null;

  while (parts.length > 0) {
    const token = parts[0].toLowerCase();
    const tierMatch = /^t([123])$/.exec(token);
    const ratingMatch = /^r(10|[1-9])$/.exec(token);
    if (tierMatch) {
      tier = Number(tierMatch[1]) as ApplicationTier;
      parts.shift();
      continue;
    }
    if (ratingMatch) {
      rating = Number(ratingMatch[1]);
      parts.shift();
      continue;
    }
    break;
  }

  const remaining = parts.join("-");
  const applicantSlugs = [slugApplicantName(displayName), slugTicketPart(displayName)].filter(Boolean);
  const matchedApplicantSlug = applicantSlugs.find((slug) => remaining.toLowerCase().startsWith(`${slug}-`));
  const roleCandidate = matchedApplicantSlug ? remaining.slice(matchedApplicantSlug.length + 1) : remaining.split("-").slice(1).join("-");
  const role = slugTicketPart(roleCandidate);

  return { tier, rating, role: role && !/^\d+$/.test(role) ? role : null };
}

export function planApplicationThreadUpdate(input: {
  action: ApplicationAction;
  currentThreadName?: string;
  displayName: string;
  role?: string | null;
  tier?: number | null;
  rating?: number | null;
}): {
  newName: string;
  sendDeclineMessage: boolean;
  archiveThread: boolean;
} {
  const existing = parseReviewFromThreadName(input.currentThreadName, input.displayName);
  const queued = hasQueuedMarker(stripThreadPrefix(input.currentThreadName ?? "")) || input.action === "queue";
  const role = input.role ? slugTicketPart(input.role) : existing.role;
  const tier = input.action === "tier" || input.action === "review" ? normalizeTier(input.tier) : existing.tier;
  const rating = input.action === "rate" || input.action === "review" ? normalizeRating(input.rating) : existing.rating;
  const status =
    input.action === "decline"
      ? "declined"
      : input.action === "accept"
        ? "accepted"
        : inferStatusFromThreadName(input.currentThreadName);

  return {
    newName: buildApplicationThreadName({ status, displayName: input.displayName, role, tier, rating, queued }),
    sendDeclineMessage: input.action === "decline",
    archiveThread: false,
  };
}

export function planApplicationThreadUpdateFromCurrentName(input: {
  action: Exclude<ApplicationAction, "rename">;
  currentThreadName?: string;
  tier?: number | null;
  rating?: number | null;
}): {
  newName: string;
  sendDeclineMessage: boolean;
  archiveThread: boolean;
} {
  const currentName = input.currentThreadName ?? "";
  const strippedName = stripThreadPrefix(currentName);
  const queuedInput = splitQueuedThreadBody(strippedName);
  const existing = parseLeadingReviewTokens(queuedInput.body);
  const tier = input.action === "tier" || input.action === "review" ? normalizeTier(input.tier) : existing.tier;
  const rating = input.action === "rate" || input.action === "review" ? normalizeRating(input.rating) : existing.rating;
  const body = existing.body || slugTicketPart(queuedInput.body) || "application";
  const reviewParts = [tier ? `t${tier}` : "", rating ? `r${rating}` : ""].filter(Boolean);
  const queued = queuedInput.queued || input.action === "queue";
  const prefix =
    input.action === "decline"
      ? DECLINE_MARKER
      : input.action === "accept"
        ? ACCEPT_MARKER
        : input.action === "queue"
          ? leadingThreadPrefix(currentName) ?? tierEmoji(tier) ?? BLUE_MARKER
          : tierEmoji(tier) ?? BLUE_MARKER;
  const newName = `${prefix}-${[...(queued ? [QUEUE_MARKER] : []), ...reviewParts, body].join("-")}`.slice(0, 100);

  return {
    newName,
    sendDeclineMessage: input.action === "decline",
    archiveThread: false,
  };
}

export function hasApplicationReviewerRole(roleIds: string[] | undefined): boolean {
  return (roleIds ?? []).some((roleId) => APPLICATION_REVIEWER_ROLE_IDS.has(roleId));
}

function tierEmoji(tier: ApplicationTier | null): string | null {
  if (tier === 1) return TIER_1_MARKER;
  if (tier === 2) return TIER_2_MARKER;
  if (tier === 3) return TIER_3_MARKER;
  return null;
}

function normalizeTier(value: number | null | undefined): ApplicationTier | null {
  return value === 1 || value === 2 || value === 3 ? value : null;
}

function normalizeRating(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 10 ? value : null;
}

function stripThreadPrefix(threadName: string): string {
  const trimmed = threadName.trim();
  const prefix = leadingThreadPrefix(trimmed);
  return prefix ? trimmed.slice(prefix.length).replace(/^[-\s]+/, "") : trimmed;
}

function leadingThreadPrefix(threadName: string): string | null {
  const trimmed = threadName.trim();
  for (const prefix of [ACCEPT_MARKER, DECLINE_MARKER, BLUE_MARKER, TIER_1_MARKER, TIER_2_MARKER, TIER_3_MARKER, "x", "X"]) {
    if (trimmed === prefix || trimmed.startsWith(`${prefix}-`) || trimmed.startsWith(`${prefix} `)) {
      return prefix === "x" || prefix === "X" ? DECLINE_MARKER : prefix;
    }
  }
  return null;
}

function splitQueuedThreadBody(threadName: string): { queued: boolean; body: string } {
  const parts = threadName.split("-").filter(Boolean);
  const queued = parts[0] === QUEUE_MARKER;
  return {
    queued,
    body: queued ? parts.slice(1).join("-") : threadName,
  };
}

function hasQueuedMarker(threadName: string): boolean {
  return splitQueuedThreadBody(threadName).queued;
}

function stripQueueMarker(threadName: string): string {
  return splitQueuedThreadBody(threadName).body;
}

function inferStatusFromThreadName(threadName: string | undefined): ApplicationThreadStatus {
  const prefix = leadingThreadPrefix(threadName ?? "");
  if (prefix === ACCEPT_MARKER) return "accepted";
  if (prefix === DECLINE_MARKER) return "declined";
  return "renamed";
}

function stripReviewTokens(threadName: string): string {
  return threadName
    .split("-")
    .filter((part) => !/^t[123]$/i.test(part) && !/^r(?:10|[1-9])$/i.test(part))
    .join("-");
}

function parseLeadingReviewTokens(threadName: string): {
  tier: ApplicationTier | null;
  rating: number | null;
  body: string;
} {
  const parts = threadName.split("-").filter(Boolean);
  let tier: ApplicationTier | null = null;
  let rating: number | null = null;

  while (parts.length > 0) {
    const token = parts[0].toLowerCase();
    const tierMatch = /^t([123])$/.exec(token);
    const ratingMatch = /^r(10|[1-9])$/.exec(token);
    if (tierMatch) {
      tier = Number(tierMatch[1]) as ApplicationTier;
      parts.shift();
      continue;
    }
    if (ratingMatch) {
      rating = Number(ratingMatch[1]);
      parts.shift();
      continue;
    }
    break;
  }

  return { tier, rating, body: parts.join("-") };
}

export function getApplicationBotEnv() {
  return {
    token: process.env.APPLICATION_BOT_TOKEN?.trim() ?? "",
    applicationId: process.env.APPLICATION_APPLICATION_ID?.trim() ?? "",
    publicKey: process.env.APPLICATION_PUBLIC_KEY?.trim() ?? "",
    guildId: process.env.APPLICATION_GUILD_ID?.trim() ?? "",
    threadsChannelId: process.env.APPLICATION_THREADS_CHANNEL_ID?.trim() || APPLICATION_THREADS_CHANNEL_ID,
    adminUserIds: new Set(
      (process.env.APPLICATION_ADMIN_USER_IDS ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  };
}

export async function registerApplicationCommands(): Promise<void> {
  const { applicationId, guildId, token } = getApplicationBotEnv();
  if (!applicationId || !guildId || !token) {
    throw new Error("Missing APPLICATION_APPLICATION_ID, APPLICATION_GUILD_ID, or APPLICATION_BOT_TOKEN");
  }

  await discordFetch(
    `/applications/${applicationId}/guilds/${guildId}/commands`,
    { method: "PUT", body: JSON.stringify(applicationCommands) },
    { token },
  );

  console.log("Registered", applicationCommands.length, "application bot guild commands.");
}

export async function fetchDiscordChannel(channelId: string, options: RequestOptions): Promise<DiscordChannel> {
  return discordFetch<DiscordChannel>(`/channels/${channelId}`, { method: "GET" }, options);
}

export async function fetchDiscordMessages(
  channelId: string,
  options: RequestOptions,
  query = "limit=25",
): Promise<DiscordMessage[]> {
  return discordFetch<DiscordMessage[]>(`/channels/${channelId}/messages?${query}`, { method: "GET" }, options);
}

export async function fetchDiscordGuildMember(
  guildId: string,
  userId: string,
  options: RequestOptions,
): Promise<DiscordMember | null> {
  try {
    return await discordFetch<DiscordMember>(`/guilds/${guildId}/members/${userId}`, { method: "GET" }, options);
  } catch {
    return null;
  }
}

export async function sendThreadMessage(channelId: string, content: string, options: RequestOptions): Promise<void> {
  await discordFetch(
    `/channels/${channelId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    },
    options,
  );
}

export async function renameThread(channelId: string, name: string, options: RequestOptions, persist = persistApplicationThread): Promise<void> {
  const updated = await discordFetch<DiscordChannel>(`/channels/${channelId}`, { method: "PATCH", body: JSON.stringify({ name }) }, options);
  if (updated.id !== channelId || updated.name !== name) throw new Error("Discord rename response could not be verified; inspect the thread before retrying.");
  try { await persist(updated); }
  catch { throw new Error("Discord thread was renamed, but the applicant database update failed. Do not repeat the Discord action; refresh the applicant record or let archive sync reconcile it."); }
}

async function persistApplicationThread(thread: DiscordChannel): Promise<void> {
  if (thread.parent_id !== APPLICATION_THREADS_CHANNEL_ID) return;
  const { HIRING_GUILD } = await import("../../lib/discord-workspace-contract");
  if (thread.guild_id !== HIRING_GUILD) throw new Error("Application server identity mismatch.");
  const { indexHiringThreads } = await import("./hiring-index");
  await indexHiringThreads(HIRING_GUILD, [thread]);
}

export async function archiveThread(channelId: string, options: RequestOptions): Promise<void> {
  await discordFetch(`/channels/${channelId}`, { method: "PATCH", body: JSON.stringify({ archived: true }) }, options);
}

export async function joinThread(threadId: string, options: RequestOptions): Promise<boolean> {
  try {
    await discordFetch(`/channels/${threadId}/thread-members/@me`, { method: "PUT" }, options);
    return true;
  } catch {
    return false;
  }
}

export async function addUserToThread(threadId: string, userId: string, options: RequestOptions): Promise<boolean> {
  try {
    await discordFetch(`/channels/${threadId}/thread-members/${userId}`, { method: "PUT" }, options);
    return true;
  } catch {
    return false;
  }
}

export async function removeUserFromThread(threadId: string, userId: string, options: RequestOptions): Promise<boolean> {
  try {
    await discordFetch(`/channels/${threadId}/thread-members/${userId}`, { method: "DELETE" }, options);
    return true;
  } catch {
    return false;
  }
}

export async function addUserToOpenApplicationThreads(
  channelId: string,
  userId: string,
  options: AddUserToOpenThreadsOptions,
): Promise<{
  scanned: number;
  added: number;
  failed: number;
}> {
  const threads = await fetchActiveThreads(channelId, options);
  let added = 0;
  let failed = 0;

  for (let i = 0; i < threads.length; i += 1) {
    const thread = threads[i];
    const ok = await addUserToThread(thread.id, userId, options);
    if (ok) added += 1;
    else failed += 1;
    options.onProgress?.({ scanned: threads.length, attempted: i + 1, added, failed });
  }

  return { scanned: threads.length, added, failed };
}

export async function removeUserFromApplicationThreads(
  channelId: string,
  userId: string,
  options: RemoveUserFromThreadsOptions,
): Promise<{
  scanned: number;
  removed: number;
  failed: number;
}> {
  const includeArchived = options.includeArchived ?? true;
  const [active, archivedPublic, archivedPrivate] = await Promise.all([
    fetchActiveThreads(channelId, options),
    includeArchived ? fetchArchivedThreads(channelId, `/channels/${channelId}/threads/archived/public`, options) : [],
    includeArchived ? fetchArchivedThreads(channelId, `/channels/${channelId}/threads/archived/private`, options) : [],
  ]);
  const threads = dedupeThreads([...active, ...archivedPublic, ...archivedPrivate]);
  let removed = 0;
  let failed = 0;

  for (let i = 0; i < threads.length; i += 1) {
    const thread = threads[i];
    const ok = await removeUserFromThread(thread.id, userId, options);
    if (ok) removed += 1;
    else failed += 1;
    options.onProgress?.({ scanned: threads.length, attempted: i + 1, removed, failed });
  }

  return { scanned: threads.length, removed, failed };
}

export async function joinApplicationThreads(channelId: string, options: JoinApplicationThreadsOptions): Promise<{
  scanned: number;
  joined: number;
  failed: number;
}> {
  const includeArchived = options.includeArchived ?? true;
  const [active, archivedPublic, archivedPrivate] = await Promise.all([
    fetchActiveThreads(channelId, options),
    includeArchived ? fetchArchivedThreads(channelId, `/channels/${channelId}/threads/archived/public`, options) : [],
    includeArchived ? fetchArchivedThreads(channelId, `/channels/${channelId}/threads/archived/private`, options) : [],
  ]);
  const threads = dedupeThreads([...active, ...archivedPublic, ...archivedPrivate]);
  let joined = 0;
  let failed = 0;

  for (let i = 0; i < threads.length; i += 1) {
    const thread = threads[i];
    const ok = await joinThread(thread.id, options);
    if (ok) joined += 1;
    else failed += 1;
    options.onProgress?.({ scanned: threads.length, attempted: i + 1, joined, failed });
  }

  return { scanned: threads.length, joined, failed };
}

export async function resolveApplicantDisplayName(input: {
  guildId: string;
  channelId: string;
  commandMember?: DiscordMember | null;
  token: string;
  fetcher?: typeof fetch;
}): Promise<string> {
  const options = { token: input.token, fetcher: input.fetcher };
  const channel = await fetchDiscordChannel(input.channelId, options);
  const messages = await fetchRelevantThreadMessages(input.channelId, options);

  const mentionedApplicant = await applicantFromMentions(input.guildId, messages, options);
  if (mentionedApplicant) return mentionedApplicant;

  const humanMessages = messages
    .filter((message) => message.author && !message.author.bot)
    .sort((a, b) => String(a.timestamp ?? a.id).localeCompare(String(b.timestamp ?? b.id)));
  const firstHuman = humanMessages[0];
  const messageName = displayNameFromMember(firstHuman?.member, firstHuman?.author);
  if (messageName) return messageName;

  if (channel.owner_id) {
    const owner = await fetchDiscordGuildMember(input.guildId, channel.owner_id, options);
    const ownerName = displayNameFromMember(owner, owner?.user);
    if (ownerName) return ownerName;
  }

  const currentName = displayNameFromThreadName(channel.name);
  if (currentName) return currentName;

  return displayNameFromMember(input.commandMember, input.commandMember?.user) ?? "applicant";
}

export async function resolveApplicationRole(input: {
  channelId: string;
  currentThreadName?: string;
  displayName: string;
  explicitRole?: string | null;
  token: string;
  fetcher?: typeof fetch;
}): Promise<string | null> {
  const explicitRole = input.explicitRole?.trim();
  if (explicitRole) return explicitRole;

  const threadRole = inferRoleFromThreadName(input.currentThreadName, input.displayName);
  if (threadRole) return threadRole;

  const options = { token: input.token, fetcher: input.fetcher };
  const roleFromEmbed = extractRoleFromApplicationEmbeds(
    await fetchRelevantThreadMessages(input.channelId, options),
  );
  if (roleFromEmbed) return roleFromEmbed;

  return null;
}

export function isThreadChannel(channel: Pick<DiscordChannel, "type">): boolean {
  return channel.type === 10 || channel.type === 11 || channel.type === 12;
}

async function fetchThreadList(path: string, options: RequestOptions): Promise<DiscordThreadList> {
  try {
    return await discordFetch<DiscordThreadList>(path, { method: "GET" }, options);
  } catch {
    return {};
  }
}

async function fetchActiveThreads(channelId: string, options: RequestOptions): Promise<DiscordChannel[]> {
  if (!options.guildId) return [];
  const list = await fetchThreadList(`/guilds/${options.guildId}/threads/active`, options);
  return (list.threads ?? []).filter((thread) => thread.parent_id === channelId);
}

async function fetchArchivedThreads(channelId: string, path: string, options: RequestOptions): Promise<DiscordChannel[]> {
  const threads: DiscordChannel[] = [];
  let before: string | null = null;

  for (let page = 0; page < 25; page += 1) {
    const query = before ? `?limit=100&before=${encodeURIComponent(before)}` : "?limit=100";
    const list = await fetchThreadList(`${path}${query}`, options);
    const pageThreads = list.threads ?? [];
    threads.push(...pageThreads);

    if (!list.has_more || pageThreads.length === 0) break;

    const nextBefore = pageThreads[pageThreads.length - 1]?.thread_metadata?.archive_timestamp;
    if (!nextBefore || nextBefore === before) break;
    before = nextBefore;
  }

  return threads.filter((thread) => thread.parent_id === channelId);
}

function displayNameFromMember(member?: DiscordMember | null, user?: DiscordUser | null): string | null {
  const value = member?.nick ?? member?.user?.global_name ?? user?.global_name ?? member?.user?.username ?? user?.username ?? "";
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function applicantFromMentions(
  guildId: string,
  messages: DiscordMessage[],
  options: RequestOptions,
): Promise<string | null> {
  const mentionedUsers = messages
    .slice()
    .sort((a, b) => String(a.timestamp ?? a.id).localeCompare(String(b.timestamp ?? b.id)))
    .flatMap((message) => message.mentions ?? [])
    .filter((user) => !user.bot);

  let firstMentionName: string | null = null;
  for (const user of mentionedUsers) {
    if (!firstMentionName) firstMentionName = displayNameFromMember(null, user);

    const member = await fetchDiscordGuildMember(guildId, user.id, options);
    if (member && hasApplicantRole(member)) {
      return displayNameFromMember(member, user);
    }
  }

  return firstMentionName;
}

function hasApplicantRole(member: DiscordMember): boolean {
  return (member.roles ?? []).some((roleId) => APPLICANT_ROLE_IDS.has(roleId));
}

function isApplicationRoleField(fieldName: string): boolean {
  const normalized = fieldName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return normalized === "what type of role are you interested in" || (normalized.includes("role") && normalized.includes("interested"));
}

function cleanApplicationRoleValue(value: string): string | null {
  const firstLine = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return null;

  const cleaned = firstLine
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~|>]/g, "")
    .trim()
    .slice(0, 60);

  return cleaned || null;
}

async function fetchRelevantThreadMessages(
  channelId: string,
  options: RequestOptions,
): Promise<DiscordMessage[]> {
  const [initialMessages, recentMessages] = await Promise.all([
    fetchDiscordMessages(channelId, options, `limit=25&after=${channelId}`).catch(() => []),
    fetchDiscordMessages(channelId, options).catch(() => []),
  ]);
  return dedupeMessages([...initialMessages, ...recentMessages]);
}

function dedupeMessages(messages: DiscordMessage[]): DiscordMessage[] {
  const seen = new Set<string>();
  const result: DiscordMessage[] = [];
  for (const message of messages) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    result.push(message);
  }
  return result;
}

function displayNameFromThreadName(name?: string): string | null {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return null;
  const withoutPrefix = stripReviewTokens(stripQueueMarker(stripThreadPrefix(trimmed)));
  const firstPart = withoutPrefix.split("-")[0]?.trim();
  return firstPart || null;
}

function dedupeThreads(threads: DiscordChannel[]): DiscordChannel[] {
  const seen = new Set<string>();
  const result: DiscordChannel[] = [];
  for (const thread of threads) {
    if (seen.has(thread.id)) continue;
    seen.add(thread.id);
    result.push(thread);
  }
  return result;
}

async function discordFetch<T = unknown>(
  path: string,
  init: RequestInit,
  options: RequestOptions,
): Promise<T> {
  const fetcher = options.fetcher ?? fetch;
  const url = `${DISCORD_API}${path}`;
  let lastError = "";

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const res = await fetcher(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bot ${options.token}`,
        ...(init.headers ?? {}),
      },
    });

    if (res.status === 429 && attempt < 5) {
      const text = await res.text().catch(() => "");
      lastError = text;
      const retryAfter = retryAfterMs(text, res.headers.get("retry-after"));
      await sleep(retryAfter);
      continue;
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Discord API ${res.status}: ${text}`);
    }

    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  throw new Error(`Discord API 429: ${lastError}`);
}

function retryAfterMs(bodyText: string, retryAfterHeader: string | null): number {
  try {
    const body = JSON.parse(bodyText) as { retry_after?: number };
    if (typeof body.retry_after === "number") return Math.max(0, Math.ceil(body.retry_after * 1000));
  } catch {
    // Fall through to the header/default handling below.
  }

  const headerSeconds = Number(retryAfterHeader);
  if (Number.isFinite(headerSeconds)) return Math.max(0, Math.ceil(headerSeconds * 1000));

  return 1_000;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

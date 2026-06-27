export const APPLICATION_THREADS_CHANNEL_ID = "1458395028568277022";

export const APPLICATION_DECLINE_MESSAGE = `Hello,

Thank you for taking the time to apply to join our development team.

After carefully reviewing your application, we have decided not to move forward with it at this time. This decision does not reflect your potential, but rather our current needs and the specific profiles we are looking for.

We encourage you to continue improving your skills and feel free to apply again in the future.

Thank you again for your interest in the project, and we wish you the best moving forward.

— ForestlyGames' Hiring Team`;

const DISCORD_API = "https://discord.com/api/v10";

type ApplicationCommandOption = {
  name: string;
  description: string;
  type: number;
  required?: boolean;
  min_length?: number;
  max_length?: number;
  options?: ApplicationCommandOption[];
};

type ApplicationCommand = {
  name: string;
  description: string;
  type: number;
  default_member_permissions: string;
  options?: ApplicationCommandOption[];
};

export type ApplicationThreadStatus = "renamed" | "declined";

type DiscordUser = {
  id: string;
  username?: string;
  global_name?: string | null;
  bot?: boolean;
};

type DiscordMember = {
  nick?: string | null;
  user?: DiscordUser;
};

type DiscordMessage = {
  id: string;
  author?: DiscordUser;
  member?: DiscordMember;
  timestamp?: string;
};

type DiscordChannel = {
  id: string;
  type: number;
  name?: string;
  owner_id?: string | null;
  parent_id?: string | null;
  thread_metadata?: { archived?: boolean; locked?: boolean };
};

type DiscordThreadList = {
  threads?: DiscordChannel[];
  has_more?: boolean;
};

type RequestOptions = {
  token: string;
  fetcher?: typeof fetch;
};

export const applicationCommands: ApplicationCommand[] = [
  {
    name: "application",
    description: "Manage application threads",
    type: 1,
    default_member_permissions: "0",
    options: [
      {
        name: "rename",
        description: "Rename this application thread with the applicant name and role",
        type: 1,
        options: [
          {
            name: "role",
            description: "Role the applicant is applying for, such as Scripter",
            type: 3,
            required: true,
            min_length: 1,
            max_length: 60,
          },
        ],
      },
      {
        name: "decline",
        description: "Send the decline message, rename this thread, and close it",
        type: 1,
        options: [
          {
            name: "role",
            description: "Role the applicant is applying for, such as Scripter",
            type: 3,
            required: true,
            min_length: 1,
            max_length: 60,
          },
        ],
      },
      {
        name: "join_threads",
        description: "Join active and recent archived application threads in the configured channel",
        type: 1,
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

export function buildApplicationThreadName(input: {
  status: ApplicationThreadStatus;
  displayName: string;
  role: string;
}): string {
  const prefix = input.status === "declined" ? "❌" : "🔵";
  const displayName = slugTicketPart(input.displayName) || "applicant";
  const role = slugTicketPart(input.role) || "role";
  return `${prefix}-${displayName}-${role}`.slice(0, 100);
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

  console.log("Registered", applicationCommands.length, "application bot guild command group.");
}

export async function fetchDiscordChannel(channelId: string, options: RequestOptions): Promise<DiscordChannel> {
  return discordFetch<DiscordChannel>(`/channels/${channelId}`, { method: "GET" }, options);
}

export async function fetchDiscordMessages(channelId: string, options: RequestOptions): Promise<DiscordMessage[]> {
  return discordFetch<DiscordMessage[]>(`/channels/${channelId}/messages?limit=25`, { method: "GET" }, options);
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

export async function renameThread(channelId: string, name: string, options: RequestOptions): Promise<void> {
  await discordFetch(`/channels/${channelId}`, { method: "PATCH", body: JSON.stringify({ name }) }, options);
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

export async function joinApplicationThreads(channelId: string, options: RequestOptions): Promise<{
  scanned: number;
  joined: number;
}> {
  const lists = await Promise.all([
    fetchThreadList(`/channels/${channelId}/threads/active`, options),
    fetchThreadList(`/channels/${channelId}/threads/archived/public?limit=100`, options),
    fetchThreadList(`/channels/${channelId}/threads/archived/private?limit=100`, options),
  ]);
  const threads = dedupeThreads(lists.flatMap((list) => list.threads ?? []));
  let joined = 0;

  for (const thread of threads) {
    const ok = await joinThread(thread.id, options);
    if (ok) joined += 1;
  }

  return { scanned: threads.length, joined };
}

export async function resolveApplicantDisplayName(input: {
  guildId: string;
  channelId: string;
  commandMember?: DiscordMember | null;
  token: string;
}): Promise<string> {
  const options = { token: input.token };
  const [channel, messages] = await Promise.all([
    fetchDiscordChannel(input.channelId, options),
    fetchDiscordMessages(input.channelId, options).catch(() => []),
  ]);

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

function displayNameFromMember(member?: DiscordMember | null, user?: DiscordUser | null): string | null {
  const value = member?.nick ?? member?.user?.global_name ?? user?.global_name ?? member?.user?.username ?? user?.username ?? "";
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function displayNameFromThreadName(name?: string): string | null {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return null;
  const withoutPrefix = trimmed.replace(/^(?:❌|🔵|x|X)[-\s]+/, "");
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
  const res = await fetcher(`${DISCORD_API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bot ${options.token}`,
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Discord API ${res.status}: ${text}`);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

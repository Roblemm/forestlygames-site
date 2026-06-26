import { getDb } from "../../db";
import { botAuditLog, discordUsers } from "../../db/schema";

export type DiscordEmbed = {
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

type PublicBotMessageInput = {
  content?: string;
  embeds?: DiscordEmbed[];
  audit?: AuditInput;
};

type AuditInput = {
  stableKey?: string;
  eventType: string;
  action: string;
  actorDiscordUserId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  guildId?: string | null;
  channelId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
};

const DISCORD_API = "https://discord.com/api/v10";

function devLogChannelId(): string | null {
  const value = process.env.DISCORD_DEV_LOG_CHANNEL_ID?.trim();
  return value && /^\d{12,32}$/.test(value) ? value : null;
}

function botToken(): string | null {
  const value = process.env.DISCORD_BOT_TOKEN?.trim();
  return value ? value : null;
}

export function getDiscordDevLogChannelId(): string | null {
  return devLogChannelId();
}

export async function recordBotAudit(input: AuditInput): Promise<void> {
  const db = getDb();
  if (input.actorDiscordUserId) {
    await db
      .insert(discordUsers)
      .values({
        id: input.actorDiscordUserId,
        developerState: "unknown",
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoNothing();
  }

  const row = {
    stableKey: input.stableKey ?? null,
    eventType: input.eventType,
    action: input.action,
    actorDiscordUserId: input.actorDiscordUserId ?? null,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    guildId: input.guildId ?? null,
    channelId: input.channelId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    metadata: input.metadata ?? null,
  };

  if (input.stableKey) {
    await db.insert(botAuditLog).values(row).onConflictDoNothing();
    return;
  }

  await db.insert(botAuditLog).values(row);
}

export async function sendPublicBotMessage(input: PublicBotMessageInput): Promise<boolean> {
  if (input.audit) {
    await recordBotAudit(input.audit);
  }

  const channelId = devLogChannelId();
  if (!channelId) {
    console.warn("[discord public bot] DISCORD_DEV_LOG_CHANNEL_ID is missing; public message suppressed.");
    return false;
  }

  const token = botToken();
  if (!token) {
    console.warn("[discord public bot] DISCORD_BOT_TOKEN is missing; public message suppressed.");
    return false;
  }

  const body = {
    content: input.content,
    embeds: input.embeds,
    allowed_mentions: { parse: [] },
  };

  try {
    const res = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bot ${token}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.error("[discord public bot]", res.status, await res.text().catch(() => ""));
      return false;
    }
    return true;
  } catch (error) {
    console.error("[discord public bot]", error);
    return false;
  }
}

export async function recordBotAuditAndLog(input: AuditInput & { summary: string; embed?: DiscordEmbed }): Promise<void> {
  await sendPublicBotMessage({
    embeds: [
      input.embed ?? {
        title: "Studio ops bot",
        description: input.summary,
        color: 0x5fca94,
        timestamp: new Date().toISOString(),
      },
    ],
    audit: input,
  });
}

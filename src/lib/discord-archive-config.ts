export type ArchiveEnvironment = {
  [key: string]: unknown;
  DISCORD_GUILD_ID?: string;
  DISCORD_ARCHIVE_GUILD_IDS?: string;
  DISCORD_BOT_TOKEN?: string;
  APPLICATION_GUILD_ID?: string;
  APPLICATION_BOT_TOKEN?: string;
};

/** Membership is not consent. An explicit list replaces (rather than extends) the default. */
export function archiveGuildIds(env: ArchiveEnvironment): string[] {
  const value = env.DISCORD_ARCHIVE_GUILD_IDS ?? env.DISCORD_GUILD_ID ?? "";
  const ids = [...new Set(value.split(",").map((id) => id.trim()).filter(Boolean))];
  if (!ids.length || ids.some((id) => !/^\d{17,20}$/.test(id))) {
    throw new Error("Configure valid DISCORD_ARCHIVE_GUILD_IDS or DISCORD_GUILD_ID.");
  }
  return ids;
}

export function requireArchiveGuild(env: ArchiveEnvironment, requested?: string): string {
  const ids = archiveGuildIds(env);
  const id = requested ?? env.DISCORD_GUILD_ID?.trim() ?? ids[0];
  if (!ids.includes(id)) throw new Error("Guild is not approved for archival access.");
  return id;
}

export function archiveBotToken(env: ArchiveEnvironment, guildId: string): string {
  requireArchiveGuild(env, guildId);
  const token = guildId === env.APPLICATION_GUILD_ID?.trim()
    ? env.APPLICATION_BOT_TOKEN : env.DISCORD_BOT_TOKEN;
  if (!token?.trim()) throw new Error("Archive bot credential is not configured for this guild.");
  return token.trim();
}

export function boundedInteger(value: unknown, fallback: number, max: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}

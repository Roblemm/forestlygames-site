import type { Guild, ThreadChannel } from "discord.js";
import { getDb } from "@/db";
import { discordChannels } from "@/db/schema";

async function joinThread(thread: ThreadChannel): Promise<boolean> {
  if (thread.archived || thread.locked) return false;
  try {
    if (!thread.joined) await thread.join();
    return true;
  } catch {
    return false;
  }
}

async function upsertThread(thread: ThreadChannel): Promise<void> {
  const db = getDb();
  await db
    .insert(discordChannels)
    .values({
      id: thread.id,
      guildId: thread.guildId,
      parentId: thread.parentId,
      parentName: thread.parent?.name ?? null,
      name: thread.name,
      channelType: "GuildPublicThread",
      purpose: "unknown",
      isArchived: thread.archived ?? false,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordChannels.id,
      set: { name: thread.name, isArchived: thread.archived ?? false, updatedAt: new Date() },
    });
}

export async function joinAllThreads(guild: Guild): Promise<number> {
  let joined = 0;
  const channels = await guild.channels.fetch();

  for (const channel of channels.values()) {
    if (!channel || channel.isDMBased() || !("threads" in channel)) continue;
    try {
      const [active, archived] = await Promise.all([
        channel.threads.fetchActive().catch(() => null),
        channel.threads.fetchArchived({ fetchAll: false, limit: 100 }).catch(() => null),
      ]);
      for (const thread of [...(active?.threads.values() ?? []), ...(archived?.threads.values() ?? [])]) {
        await upsertThread(thread);
        if (await joinThread(thread)) joined++;
      }
    } catch {
      // no access to this channel's threads
    }
  }

  return joined;
}

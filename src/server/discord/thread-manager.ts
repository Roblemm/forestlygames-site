import type { Guild, ThreadChannel } from "discord.js";
import { getDb } from "../../db";
import { discordChannels } from "../../db/schema";

async function withTimeout<T>(label: string, promise: Promise<T>, ms = 20_000): Promise<T | null> {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timeout = setTimeout(() => {
          console.warn(`[thread-manager] timed out while ${label}`);
          resolve(null);
        }, ms);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function joinThread(thread: ThreadChannel): Promise<boolean> {
  if (thread.archived || thread.locked) return false;
  try {
    if (!thread.joined) await withTimeout(`joining thread ${thread.id}`, thread.join());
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
  const threadableChannels = [...channels.values()].filter((channel) => channel && !channel.isDMBased() && "threads" in channel);
  const concurrency = 8;

  console.log(`[thread-manager] scanning threads in ${threadableChannels.length} channels`);

  for (let i = 0; i < threadableChannels.length; i += concurrency) {
    const batch = threadableChannels.slice(i, i + concurrency);
    const joinedInBatch = await Promise.all(
      batch.map(async (channel) => {
        if (!channel || !("threads" in channel)) return 0;
        try {
          const [active, archived] = await Promise.all([
            withTimeout(`fetching active threads for ${channel.id}`, channel.threads.fetchActive().catch(() => null)),
            withTimeout(`fetching archived threads for ${channel.id}`, channel.threads.fetchArchived({ fetchAll: false, limit: 100 }).catch(() => null)),
          ]);
          let channelJoined = 0;
          for (const thread of [...(active?.threads.values() ?? []), ...(archived?.threads.values() ?? [])]) {
            await upsertThread(thread);
            if (await joinThread(thread)) channelJoined++;
          }
          return channelJoined;
        } catch {
          return 0;
        }
      }),
    );
    joined += joinedInBatch.reduce((total, count) => total + count, 0);
    console.log(`[thread-manager] scanned ${Math.min(i + concurrency, threadableChannels.length)}/${threadableChannels.length} channels, joined ${joined} threads`);
  }

  return joined;
}

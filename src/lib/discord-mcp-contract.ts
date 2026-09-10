import * as z from "zod/v4";

// Explicit owner-approved destination. Never derive write access from archive visibility.
export const discordMcpDestination = { guildId: "000000000000000000", channelId: "1306597648144531506" } as const;
export const discordPostMessageInput = z.object({
  channelId: z.literal(discordMcpDestination.channelId).default(discordMcpDestination.channelId),
  content: z.string().min(1).max(2000).refine(s => s.trim().length > 0, "Message cannot be blank."),
  requestId: z.uuid(), reason: z.string().trim().min(1).max(500),
  dryRun: z.boolean().default(true),
}).strict();

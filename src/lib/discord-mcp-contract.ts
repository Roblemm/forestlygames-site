import * as z from "zod/v4";

// Retained only as the backwards-compatible default, not a destination allowlist.
export const discordMcpDestination = { guildId: "000000000000000000", channelId: "1306597648144531506" } as const;
export const DISCORD_ATTACHMENT_TOTAL_BYTES = 3 * 1024 * 1024;
const attachment = z.object({
  filename: z.string().min(1).max(200).regex(/^[^\x00-\x1f\x7f/\\]+$/, "Use a filename, not a path."),
  contentType: z.string().max(100).regex(/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/).default("application/octet-stream"),
  dataBase64: z.string().min(4).max(4 * Math.ceil(DISCORD_ATTACHMENT_TOTAL_BYTES / 3)).regex(/^[A-Za-z0-9+/]+={0,2}$/, "Provide standard padded base64 bytes, without a data: prefix.").refine(s => s.length % 4 === 0, "Base64 length must be a multiple of four."),
  description: z.string().max(1024).optional(),
}).strict();
export const discordPostMessageInput = z.object({
  channelId: z.string().regex(/^\d{17,20}$/).default(discordMcpDestination.channelId).describe("Destination Discord server channel or existing thread ID; not restricted to logs. Defaults to logs for compatibility."),
  guildId: z.string().regex(/^\d{17,20}$/).optional().describe("Optional expected server ID; verified live. Specify the application server ID to use the application bot credential."),
  content: z.string().max(2000).default(""),
  attachments: z.array(attachment).max(10).optional().describe("Actual file uploads, including images/GIFs: filename, MIME contentType, dataBase64 bytes and optional description. Up to 10 files, 3 MiB decoded total. URLs/local paths are not file bytes; put media links in content for ordinary Discord previews."),
  requestId: z.uuid(), reason: z.string().trim().min(1).max(500),
  dryRun: z.boolean().default(true),
}).strict().superRefine((a, ctx) => {
  if (!a.content.trim() && !a.attachments?.length) ctx.addIssue({ code: "custom", message: "Provide message text or at least one attachment." });
  const bytes = (a.attachments ?? []).reduce((n, f) => n + f.dataBase64.length / 4 * 3 - (f.dataBase64.endsWith("==") ? 2 : f.dataBase64.endsWith("=") ? 1 : 0), 0);
  if (bytes > DISCORD_ATTACHMENT_TOTAL_BYTES) ctx.addIssue({ code: "custom", path: ["attachments"], message: "Attachments exceed the 3 MiB total upload limit." });
  if (new Set(a.attachments?.map(f => f.filename)).size !== (a.attachments?.length ?? 0)) ctx.addIssue({ code: "custom", path: ["attachments"], message: "Attachment filenames must be unique." });
});

export const discordChannelAccessInput = z.object({
  channelId: z.string().regex(/^\d{17,20}$/),
  guildId: z.string().regex(/^\d{17,20}$/).optional(),
  userIds: z.array(z.string().regex(/^\d{17,20}$/)).min(1).max(20).optional().describe("Check these exact users before mentioning them. Without this, returns a paginated server-member access report."),
  after: z.string().regex(/^\d{17,20}$/).optional().describe("Server member pagination cursor; use only without userIds."),
  limit: z.number().int().min(1).max(100).default(50),
}).strict().refine(a => !(a.userIds && a.after), "after cannot be used with userIds");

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
  replyToMessageId: z.string().regex(/^\d{17,20}$/).optional().describe("Native Discord reply to this message in the destination channel/thread. Target must exist and be readable; no cross-channel replies."),
  pingReplyAuthor: z.boolean().optional().describe("Opt in to notifying the replied-to author. Requires replyToMessageId. Omitted/false is silent; live access and existing thread membership required when true."),
  allowedUserMentions: z.array(z.string().regex(/^\d{17,20}$/)).max(20).optional().describe("Explicit user IDs to ping (max 20). Include <@USER_ID> in content as well. Omitted/empty means no pings. Each user must have verified access; in threads they must already be joined. Roles, @everyone and @here remain suppressed. Use when the user requests a ping/notification."),
  attachments: z.array(attachment).max(10).optional().describe("Actual file uploads, including images/GIFs: filename, MIME contentType, dataBase64 bytes and optional description. Up to 10 files, 3 MiB decoded total. URLs/local paths are not file bytes; put media links in content for ordinary Discord previews."),
  requestId: z.uuid(), reason: z.string().trim().min(1).max(500),
  dryRun: z.boolean().default(true),
}).strict().superRefine((a, ctx) => {
  if (!a.content.trim() && !a.attachments?.length) ctx.addIssue({ code: "custom", message: "Provide message text or at least one attachment." });
  if (a.pingReplyAuthor && !a.replyToMessageId) ctx.addIssue({code:"custom",path:["pingReplyAuthor"],message:"pingReplyAuthor requires replyToMessageId."});
  const mentioned = new Set([...a.content.matchAll(/<@!?(\d{17,20})>/g)].map(match => match[1]));
  if (new Set(a.allowedUserMentions).size !== (a.allowedUserMentions?.length ?? 0)) ctx.addIssue({code:"custom",path:["allowedUserMentions"],message:"User mention IDs must be unique."});
  if (a.allowedUserMentions?.some(id => !mentioned.has(id))) ctx.addIssue({code:"custom",path:["allowedUserMentions"],message:"Every allowed user mention must appear as <@USER_ID> in content."});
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

export const discordListThreadsInput = z.object({
  parentChannelId: z.string().regex(/^\d{17,20}$/),
  guildId: z.string().regex(/^\d{17,20}$/).optional(),
  mode: z.enum(["active", "archived_public", "archived_private", "archived_joined_private"]).default("active"),
  cursor: z.string().max(100).optional().describe("Exact nextCursor from the previous page; keep parent, guild and mode unchanged."),
  limit: z.number().int().min(1).max(100).default(50),
}).strict().refine(a => !a.cursor || (["active","archived_joined_private"].includes(a.mode) ? /^\d{17,20}$/.test(a.cursor) : /^\d{4}-\d{2}-\d{2}T/.test(a.cursor) && Number.isFinite(Date.parse(a.cursor))), "Cursor must be a snowflake for active/joined-private mode or an ISO timestamp for public/private archives.");
export const discordCreateThreadInput = z.object({
  parentChannelId: z.string().regex(/^\d{17,20}$/),
  guildId: z.string().regex(/^\d{17,20}$/).optional(),
  name: z.string().trim().min(1).max(100),
  visibility: z.enum(["public","private"]).default("public"),
  sourceMessageId: z.string().regex(/^\d{17,20}$/).optional().describe("Start a public/announcement thread from an existing message in the parent. Required for announcement channels."),
  starterContent: z.string().trim().min(1).max(2000).optional().describe("Required initial post for a forum parent. For text/announcement threads, send separately with discord_post_message after creation."),
  appliedTagIds: z.array(z.string().regex(/^\d{17,20}$/)).max(5).default([]).describe("Forum tag IDs from discord_list_child_threads parent metadata."),
  autoArchiveDuration: z.union([z.literal(60),z.literal(1440),z.literal(4320),z.literal(10080)]).default(1440),
  invitable: z.boolean().default(false).describe("Private threads only: whether non-moderators can invite others. Default false. No users are explicitly added by this tool."),
  requestId: z.uuid(), reason: z.string().trim().min(1).max(500), dryRun: z.boolean().default(true),
}).strict().refine(a => !(a.visibility === "private" && a.sourceMessageId), "A private thread cannot be started from a message.")
.refine(a => !a.starterContent || !/<@!?&?\d+>|@everyone|@here/.test(a.starterContent), "Use plain names in a new forum post; mentions could invite or notify people.");

const ownMessageTarget = {
  channelId: z.string().regex(/^\d{17,20}$/),
  messageId: z.string().regex(/^\d{17,20}$/),
  guildId: z.string().regex(/^\d{17,20}$/).optional(),
  expectedVersion: z.string().regex(/^[a-f0-9]{64}$/).optional().describe("Version returned by this tool's dryRun preview. Required when dryRun=false; prevents changes based on stale message contents."),
  requestId: z.uuid(), reason: z.string().trim().min(1).max(500), dryRun: z.boolean().default(true),
};
export const discordEditMessageInput = z.object({
  ...ownMessageTarget,
  content: z.string().max(2000).optional().describe("Replacement message text; omission preserves text. Empty text is allowed only if retained attachments/embeds/components keep the message nonempty."),
  retainAttachmentIds: z.array(z.string().regex(/^\d{17,20}$/)).max(10).optional().describe("Existing attachment IDs to KEEP. Omit to preserve all files; [] removes all. Does not upload new files."),
  allowedUserMentions: z.array(z.string().regex(/^\d{17,20}$/)).max(20).optional().describe("Explicit users allowed in edited content; omission suppresses pings. Matching user mention text and access checks required. An edit does not guarantee a new notification; use a new authorized message for a fresh ping."),
}).strict().superRefine((a,ctx)=>{
 if(!a.dryRun&&!a.expectedVersion)ctx.addIssue({code:"custom",path:["expectedVersion"],message:"Read dryRun preview and supply its expectedVersion before editing."});
 if(a.content===undefined&&a.retainAttachmentIds===undefined)ctx.addIssue({code:"custom",message:"Provide content or retainAttachmentIds to edit."});
 for(const key of ["retainAttachmentIds","allowedUserMentions"] as const)if(new Set(a[key]).size!==(a[key]?.length??0))ctx.addIssue({code:"custom",path:[key],message:"IDs must be unique."});
});
export const discordDeleteMessageInput = z.object(ownMessageTarget).strict().refine(a=>a.dryRun||!!a.expectedVersion,"Read dryRun preview and supply its expectedVersion before deleting.");


export function normalizeDiscordReactionEmoji(value:string):string {
 const custom=/^<a?:([A-Za-z0-9_]{2,32}):(\d{17,20})>$/.exec(value);
 return custom ? `${custom[1]}:${custom[2]}` : value;
}
export const discordAddReactionInput=z.object({
 channelId:z.string().regex(/^\d{17,20}$/),messageId:z.string().regex(/^\d{17,20}$/),
 guildId:z.string().regex(/^\d{17,20}$/).optional().describe("Expected server; selects the application bot when applicable."),
 emoji:z.string().trim().min(1).max(100).refine(value=>{
  const normalized=normalizeDiscordReactionEmoji(value);
  return /^[A-Za-z0-9_]{2,32}:\d{17,20}$/.test(normalized) || ([...new Intl.Segmenter("en",{granularity:"grapheme"}).segment(value)].length===1 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(value));
 },"Use one Unicode emoji or custom name:id / <:name:id> / <a:name:id>; not :shortcodes: or URLs.").describe("One Unicode emoji (👍, ❤️, 👨‍👩‍👧‍👦) or custom name:id / <:name:id> / <a:name:id>. Do not URL-encode; the backend encodes it."),
 requestId:z.uuid(),reason:z.string().trim().min(1).max(500),dryRun:z.boolean().default(true),
}).strict();

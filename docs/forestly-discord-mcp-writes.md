# Discord messages and file attachments through MCP

`discord_post_message` can post to any server message channel or existing thread accessible to the configured bot. Logs (`1306597648144531506`) remains the default only. The backend resolves the live channel identity before sending. Text, announcement, voice/stage text chat and existing public/private/announcement threads are supported. For forum/media channels, supply an existing post/thread ID, not the parent channel ID. Categories and DMs are not supported. Use `discord_create_thread` to create supported threads. Posting does not invite bots, join private threads or change permissions.

Owner OAuth scope `mcp:discord:write` remains required, separately from project/finance/Roblox scopes. Existing Discord write grants now cover the expanded destinations. A connection without that grant must authorize it. Refresh the connector's tool list if it still advertises logs-only posting. The configured bot must have the relevant Discord visibility, Send Messages/Send Messages in Threads and Attach Files permissions. Archive visibility does not grant those permissions.

## Inputs

- `channelId`: exact Discord channel or thread snowflake. Defaults to logs. Resolve IDs from archive channel listings or a Discord channel link; never invent an ID.
- `guildId`: optional expected server snowflake, checked against live channel identity. Truboo uses its own bot identity in every server. The bot can only post in servers where it is installed and permitted.
- `content`: up to 2,000 characters of text/Discord Markdown. May be omitted for attachment-only messages.
- `attachments`: optional array of up to 10 files. Each has `filename`, `contentType` (MIME type, defaults to application/octet-stream), `dataBase64` (standard padded base64), and optional `description` (up to 1,024 characters). Total decoded file bytes cannot exceed 3 MiB (3,145,728 bytes). Filenames must be unique basenames, not paths. Images, animated GIFs, text and other documents upload as actual Discord attachments.
- `requestId`: fresh UUID for a new send; reuse the same ID and identical arguments when checking/retrying that logical request.
- `reason`: why this message is being sent, up to 500 characters.
- `dryRun`: defaults to true. Validates payload, file metadata and live channel visibility without sending. Set false for the authorized message. Preview does not guarantee Discord send/file permissions.

The request must contain nonblank text or at least one attachment. File bytes are uploaded using Discord multipart `files[n]` and `payload_json`. Preserve original GIF bytes to keep animation. Do not put a local path, HTTP URL, or `data:` URL into `dataBase64`. The tool cannot read a caller's filesystem or download arbitrary links. A media URL in `content` is an ordinary message link that Discord may preview, not a file upload. Clients must be able to supply file bytes; smaller files are more practical when a model must emit the base64 itself.

Example (small text file; image/GIF uploads use the same structure with their actual bytes):

```json
{
  "channelId": "<actual channel or thread ID>",
  "content": "Here is the update.",
  "attachments": [{ "filename": "update.txt", "contentType": "text/plain", "dataBase64": "SGVsbG8h" }],
  "requestId": "<fresh UUID>",
  "reason": "Owner requested the update in this channel",
  "dryRun": true
}
```

User pings are opt-in through `allowedUserMentions`; omitted or empty keeps them disabled. Role, @everyone and @here pings remain suppressed. Replies and custom embeds are not part of this tool. Routine channel messages and attachments do not need a separate new permission scope beyond Discord write.

## Retry and audit behavior

Intent is persisted before the Discord POST. File metadata and SHA-256 hashes identify the exact request without storing base64 bytes in the activity log. Identical repeated IDs return the saved outcome; changed contents/destinations/files are rejected. Concurrent sends compete for the unique audit ID. No automatic external POST retries occur. Rate-limit rejections report `retryAfterSeconds`; wait before a new request. Network/5xx/response-verification failures remain uncertain. Inspect `forestly_get_action_status` and channel history before considering another send. A crash after send can leave `attempting` state.

Successful results include Discord message ID/link and uploaded attachment IDs/URLs. Archive ingestion will pick up messages only in configured archive guilds/channels; expanded write access does not expand archive scope. Bot tokens remain in Vercel. No database migration or new secret is required.

The backend permits up to 4,300,000 request bytes specifically for this write operation to accommodate base64 expansion within Vercel's 4.5 MB function payload limit. Other operations retain their 32 KiB input limit. Tool transport/client limits can be lower.

References: [Discord multipart uploads](https://docs.discord.com/developers/reference#uploading-files), [Discord messages](https://docs.discord.com/developers/resources/message), [Vercel function limits](https://vercel.com/docs/functions/limitations).


## Inspect access before referencing people

Call `discord_check_channel_access` with `channelId`, optional expected `guildId`, and `userIds` (1–20 exact Discord user IDs). It reads live guild roles, channel overwrites, parent permissions and thread membership without joining, inviting, posting or notifying anyone. It uses the same configured bot selection as posting.

Each user has `canView`, `canReadHistory`, `threadMember`, and `safeToMentionWithoutAdding`. `null` means unknown. Private-thread membership alone does not override a denied parent VIEW_CHANNEL permission. Conversely owners, administrators and users with MANAGE_THREADS can view private threads without being joined. Public threads may be visible to many people who have not joined. Therefore **only use a thread mention when `safeToMentionWithoutAdding` is true**; otherwise use a plain display name. Avoid role mentions in threads, which may add multiple people. The posting backend also rechecks user mentions in threads and rejects nonmembers, denied/unknown access and all role mentions before sending. The read-only check does not send notifications. Posting can request real user pings with `allowedUserMentions` after the access check succeeds.

Without `userIds`, the tool pages through server members using `limit` (default 50, max 100) and `after`. Continue with `nextAfter` while `hasMore` is true. These are server-member pages with per-user access results, not a complete list of thread participants or guaranteed viewers. Listing may require the GUILD_MEMBERS privileged intent; a listing failure is returned explicitly and targeted user checks can still work. Thread membership lists are bounded to the first 100 entries; missing entries on an incomplete list remain unknown, with individual lookups for targeted checks.

Access is a timestamped snapshot, not an atomic send-time guarantee. It describes visibility/history, not permission to post, online status, or whether the user has read a message. Archived/locked thread state is included separately. No DM inspection is supported.

Sources: [Discord permissions](https://docs.discord.com/developers/topics/permissions), [Threads](https://docs.discord.com/developers/topics/threads), [Thread membership API](https://docs.discord.com/developers/resources/channel), [Discord Threads FAQ](https://support.discord.com/hc/en-us/articles/4403205878423-Threads-FAQ).


## Create threads and list children

`discord_list_child_threads({parentChannelId})` returns live active child threads with IDs, names, Discord links, privacy and archived/locked state. Parent metadata includes forum `availableTags` and `requiresTag`. Optional `guildId` checks server identity without changing the bot. The tool is read-only and never joins a thread.

Use `mode` to select `active` (default), `archived_public`, `archived_private`, or `archived_joined_private`. The last mode includes only private threads joined by the selected bot. Private archive listing may require Manage Threads; errors are not empty lists. Follow `nextCursor` while `hasMore` with the same parent/guild/mode and `limit` (1–100, default 50). Active results are parent-filtered from the live guild endpoint, sorted by ID; archived public/private cursors are archive timestamps and joined-private cursors are thread IDs. Copy cursors exactly. Active pages are refreshed on each call and can change; one mode/page is not an exhaustive cross-mode list.

`discord_create_thread` requires owner `mcp:discord:write`, `parentChannelId`, `name` (1–100 characters), fresh `requestId` UUID and `reason`. `dryRun` defaults true. List existing children first to avoid creating another thread for the same work; different request IDs can deliberately create same-name threads.

Supported creation:

- Text parent: public (default) or private standalone thread via `visibility`. Optionally use `sourceMessageId` for a public thread attached to an existing parent message.
- Announcement parent: public thread with required `sourceMessageId`.
- Forum parent: public post with required `starterContent` (1–2,000 characters) and `appliedTagIds` (up to five); tag IDs must belong to the parent, and a tag is mandatory when the forum requires one. Starter mentions are rejected and allowed_mentions disables pings.
- Media parents: child listing supported; creation with starter media files is not implemented. Categories, DMs and nested threads are not valid parents.

`autoArchiveDuration` accepts 60, 1440 (default), 4320 or 10080 minutes; Discord enforces server support and permissions. Private `invitable` defaults false, preventing non-moderators from inviting others. This tool does not explicitly invite users; Discord's normal creation/visibility behavior applies. Public threads inherit parent visibility. Use the access tool before mentioning people.

For text/announcement threads, send initial text/files afterward with `discord_post_message` using the returned thread ID and a separate request ID. Forum starter content is included in the single creation request. A successful result includes thread ID/link immediately, without waiting for archive ingestion.

Creation intent/outcome is persisted in the existing activity log under `mcp.discord.thread`. Reusing an identical request ID returns the saved outcome without creating again; changed inputs under the same ID are rejected. There are no automatic POST retries. On attempting/uncertain outcomes, inspect `forestly_get_action_status` and list child threads before considering another creation. A 429 returns retryAfterSeconds. Preview validates parent/message/tag compatibility, not all Discord creation permissions. No database migration or new credential is required.

Reference: [Discord channel/thread API](https://docs.discord.com/developers/resources/channel).


## Real user pings

When asked to ping or notify someone, use `discord_post_message` with both `content: "<@USER_ID> ..."` and `allowedUserMentions: ["USER_ID"]`. Resolve the real user ID first; include at most 20 unique IDs, all present as user mentions in the message text. Listing an ID without the mention text is rejected. Omitted/empty lists preserve silent behavior and existing retry identities when omitted.

The backend checks every requested user's current channel access before sending. In threads, every user reference must also be confirmed joined, even if the user has moderator visibility. Denied/unknown access and nonmembership block the send; the tool does not invite people to make pings work. Role mentions in threads remain blocked. Ordinary channel role/everyone/here pings remain suppressed. Forum starter mentions remain disallowed; after thread creation, use this posting tool once access and membership are confirmed.

Discord receives `allowed_mentions: { parse: [], users: ["USER_ID"], replied_user: false }` for an opted-in send. The same payload is used inside multipart uploads. Preview/results include `allowedUserMentions` and set `mentionsDisabled` to false only when that list is nonempty. Allowed recipients are part of the audit/idempotency identity; changing them requires a fresh request ID. Do not resend a completed request just to add pings unless the user requested a new notification.

This enables Discord's real user-mention behavior; it cannot guarantee a push notification because recipient notification settings still apply. A successful API send is not confirmation that someone was notified or read it. [Discord allowed mentions](https://docs.discord.com/developers/resources/message#allowed-mentions-object).


## Edit or delete the bot's own messages

`discord_edit_message` and `discord_delete_message` use the existing owner `mcp:discord:write` scope. Supply exact `channelId`, `messageId`, optional `guildId` (verifies the target server; Truboo keeps the same identity), a fresh `requestId` UUID and `reason`. The backend fetches `/users/@me` and the live message, then requires the message author to equal that bot. Manage Messages permission does not bypass this check. Other users/bots, webhook messages and system messages are excluded. Messages posted directly by the selected bot outside MCP are eligible too.

First call with `dryRun:true` (the default). The preview shows current message text/attachments and returns `expectedVersion`. Then execute the authorized action using that version and `dryRun:false`. This is an API preflight, not a requirement to ask the user for a second confirmation. A mismatch blocks stale edits/deletions; the caller should inspect a fresh preview before retrying. Discord has no atomic version lock here, so concurrent changes after preflight remain possible.

For edits, provide replacement `content`, `retainAttachmentIds`, or both. Omitted content preserves text. Omitted `retainAttachmentIds` preserves every existing file; a supplied array is the exact list to keep, and `[]` removes all attachments. Unknown IDs are rejected. An edit cannot leave the message empty unless attachments, embeds or components remain. Embeds/components are preserved, not edited by these inputs. New file uploads are not supported in edits; use posting for a new message with files.

Edits explicitly set allowed_mentions rather than inheriting Discord defaults. `allowedUserMentions` is optional and uses the same content/access/thread-membership checks as posting; omitted means suppressed. Editing does not guarantee a new notification—use a separately authorized new message for a fresh ping.

Deletion removes only the selected Discord message, not archive or audit history. Thread-starter deletion is excluded to avoid turning a message operation into thread deletion. No bulk purge or channel/thread deletion is exposed. A preflight 404 is not automatically treated as a successfully deleted bot-owned message.

Both tools save a before snapshot and durable intent/outcome. Identical repeated request IDs return the saved result, even after a completed deletion makes the live message unavailable. Changed inputs under the same ID are rejected. Uncertain/attempting operations are never automatically repeated; inspect `forestly_get_action_status` and live Discord state. Successful edit results return the new version and message link. Archive reads may retain an older edit until ingestion revisits it; archived deleted messages are intentionally retained.

No migration or new credentials are required. Tests use mocked Discord mutations, not real message edits/deletions. [Discord message API](https://docs.discord.com/developers/resources/message).


## Native Discord replies

Use `discord_post_message` with `channelId` set to the original message's channel/thread and `replyToMessageId` set to its message ID. This creates Discord's native reply reference, including for image/GIF/file replies. It does not create a thread or support cross-channel replies. The backend verifies the live target before sending; `fail_if_not_exists:true` prevents silently posting a standalone message if the target disappears. Discord enforces reply eligibility and Read Message History/Send Messages permissions.

The reply author is not notified by default. Set `pingReplyAuthor:true` only when a notification is requested; unlike `allowedUserMentions`, this does not require mention text in content. The backend checks the author's current access and, in threads, existing membership before enabling `allowed_mentions.replied_user`. Unknown/denied access blocks the send. Explicit mentions in the body still use `allowedUserMentions` and its existing safeguards. A silent reply can reference an older message without inviting its author.

Preview/results include the target ID, author ID, and reply notification choice. Both new inputs participate in durable retry identity; omitting them preserves older request identities. Existing `dryRun`, UUID, write scope, audit, and uncertain-outcome rules apply.


### Preview failures

Edit/delete previews retry once on transient backend/network failures (two attempts maximum, 15 seconds per backend attempt). Actual edits, deletions, and message sends never retry automatically. Backend errors are returned as MCP `isError` results with the operation, original request ID when supplied, HTTP status when available, and recovery guidance. A failed preview performs no mutation. Missing resources (404), permission/ownership failures (403), stale versions (409), and rate limits (429) are distinguished from transient failures. Correct IDs/bot selection or inspect a new preview as directed; do not blindly repeat an uncertain executed write.


## Message reactions

`discord_add_reaction` adds one normal bot reaction to an existing message by any author. Supply `channelId`, `messageId`, `emoji`, a fresh UUID `requestId`, and `reason`. Optional `guildId` verifies the server and uses Truboo’s identity in every server. `dryRun:true` (default) only checks the target; `dryRun:false` applies the authorized reaction. No message version is required.

Use literal Unicode emoji (`👍`, `❤️`, `👨‍👩‍👧‍👦`, flags or skin tones) or exact custom emoji `name:id`, `<:name:id>`, or `<a:name:id>`. Shortcodes such as `:thumbsup:`, URLs, multiple emoji and already URL-encoded strings are rejected. The backend normalizes custom markup and URL-encodes the emoji as one path segment. Custom emoji availability and permissions are enforced by Discord.

Uses owner `mcp:discord:write` authorization. Supports accessible server channels and existing threads, with live server/channel/message identity checks. Discord requires Read Message History and additionally Add Reactions when this is the first reaction using that emoji. Preview does not guarantee all permissions or emoji availability. Reactions send no mention text and do not invite users; notification delivery is not guaranteed. Adding the same emoji as the same bot does not stack duplicate reactions. This tool does not remove reactions or affect anyone else's reactions.

Intent/outcome are audited before/after the Discord PUT to the bot's `@me` reaction endpoint. Identical UUID retries return saved status; changed payloads under the same ID fail. Rate-limit errors return `retryAfterSeconds`; resolve a rejection before using a new ID. Uncertain execution is never automatically repeated; inspect `forestly_get_action_status` and the live message. Tests use mocked writes, not real Discord reactions.


## Truboo across servers

Truboo now uses `DISCORD_BOT_TOKEN` for every MCP operation and message sync, including Hiring. The `APPLICATION_*` credentials belong exclusively to the separate staff Applications bot. Specifying `guildId` verifies the destination; it never changes bot identity. An older message written by the staff bot is not editable/deletable by Truboo.

Teams retains its current command set. Hiring (1456519652279586992) and Testing for game testers (1404468879534723072) start with no Truboo slash commands. The Teams interaction endpoint also rejects commands, buttons and modals from other servers and DMs. Profiles may be replaced with `TRUBOO_SERVER_PROFILES_JSON`; this does not itself enable message syncing. Archive approval remains the explicit `DISCORD_ARCHIVE_GUILD_IDS` list.

Message sync copies messages and thread metadata into Forestly's searchable database; it never moves, hides, or deletes messages in Discord. The initial history window remains 150 days. Access is limited to what Truboo can read, including accessible private threads; inaccessible channels require a role/overwrite or thread membership change by server staff. No automatic private-thread invitations are performed. MCP archive reads retain explicit server IDs and the Teams default. This rollout does not add a public AI chat command or automatically expose cross-server context to Discord users.

The scheduler calls all approved configured servers sequentially each scheduled run, keeping bounded calls, durable cursors, and the shared bot rate-limit state. The local `scripts/truboo-sync.ts --guilds=ID,ID` checks Truboo access; add `--apply --runs=5` for bounded resumable database sync passes. It shares leases/cursors with hosted syncing and must not run the Teams operations worker against other servers. Finishing passes does not prove full backfill completion.


## Hiring, careers and live context tools

Start with `forestly_get_discord_server_guide`. It identifies Teams, Hiring and Testing plus the Hiring application parent (`1458395028568277022`) and careers forum (`1507863923087511562`). `discord_list_channels_live` gives live server channel metadata and active threads with paging/name/parent filters. `discord_get_channel` gives the current thread state or forum tags. Archived child threads remain in `discord_list_child_threads` with its public/private modes. Archive search/timeline must include the intended `guildId`; omission still defaults to Teams.

`discord_get_message` returns a live message and reactions: emoji, total/normal/burst counts when supplied, and whether Truboo has reacted. `discord_list_reaction_users` pages the people behind one emoji, separately for normal/burst reactions. These are live snapshots and may change during pagination. They never add/remove reactions or join threads. Deleted/inaccessible messages return errors, not empty results. Use them to reconcile uncertain operations.

`discord_update_thread` supports name, archived and locked changes, including careers forum posts. It requires a dry-run version preview before execution, checks live guild/thread identity, and rejects parent channels. Archived threads must be explicitly reopened before renaming or changing the lock. Archiving closes/hides a thread without deleting its history. No member invitations, mass changes, or messages are implicit. This tool uses durable audit/request identities; uncertain changes are never automatically repeated. Discord permissions still apply.

`forestly_list_applicants` reads the new `discord_hiring_applicants` database index. Filter by queued, applicant specialty role, status, tier, minimum rating, archived or text/private-note content. Sort by rating, tier, role or most recently observed metadata. Paging uses offset/limit; changing records can move pages. Role facets show indexed specialties, not Discord permission roles. There is one record per application thread, not necessarily one per person; the bot does not guess a Discord user ID from thread ownership. Raw unresolved ticket names retain unknown roles. Accepted/declined state is read from staff markers; reviewed means a rating/tier exists, not a hiring decision.

`forestly_get_applicant` reads one record and its private notes; `refresh:true` verifies its live parent and refreshes the index before reading. Notes use a composite time/ID cursor that preserves timestamp precision. `forestly_review_applicant` supports rename, queue, rate (1–10), tier (1–3) and combined review, using the existing staff naming conventions. Preview returns the proposed name and version. It preserves recognized accepted/declined markers and existing queue/review values; it does not send acceptance/rejection messages or make hiring decisions. Rename needs a verified display name and optional specialty. Archived applications must be deliberately reopened first. All writes require owner `mcp:discord:write` and explicit intent; private reads also verify owner `mcp:read`.

`forestly_add_applicant_note` appends a private Forestly database note, never a Discord message. It is previewable and stores its audit record and note atomically; UUID reuse cannot duplicate it. Notes survive later staff renames and synchronization. Do not quote private notes in applicant-facing or public careers messages unless explicitly authorized.

The applicant index refreshes during active/archived thread discovery and after successful MCP updates. `observed_at` describes metadata freshness, not application time. Discovery is bounded and not a completeness guarantee. Existing application bot commands and identity remain separate; both bots' visible naming changes converge through syncing. No new Discord slash commands are registered.

Careers workflow: inspect forum tags and existing posts, then use `discord_create_thread` with the Hiring `guildId`, careers `parentChannelId`, public visibility, title/name, starterContent, and any required appliedTagIds. This existing tool creates real forum posts. Send additional files with `discord_post_message` in the resulting thread, edit Truboo's starter with `discord_edit_message`, and close old jobs with `discord_update_thread(archived:true)`. Do not publish or close real jobs merely to test a capability. Forum posts and their archived thread discovery already participate in message syncing; new/closed posts may take a scheduled pass to appear.

Migration `0026_discord_hiring.sql` adds applicant metadata and private notes; initial indexing derives metadata from already-synced application threads. Existing Discord conversations and applicant ratings are not changed by migration/indexing.

`discord_list_messages_live` reads a current channel/thread timeline directly from Discord, newest first, with `before`/`nextBefore` pagination. It is useful while database backfill is catching up; reads do not themselves import messages. Forum parents require selecting a child post first.

For a targeted metadata refresh/backfill bootstrap, `scripts/sync-hiring-index.ts` discovers active and archived application/careers threads with bounded pagination and persists their metadata/index. It changes no Discord thread or message. Normal syncing then imports their message histories.

### Staff Applications bot database updates

The separate Applications bot now persists the confirmed Discord thread response after its rename-based commands and buttons (rename, rate, tier, review, queue, accept, decline). These upserts use the shared applicant index and preserve private notes. If Discord succeeds but database persistence fails, the response explicitly reports partial success and tells staff not to repeat the Discord action; a refresh or archive sync reconciles the record.

Use `forestly_check_application_thread(threadId)` for a live, read-only check of `indexed`, `needsIndex`, `needsRename`, and `indexMatchesLive`. Missing database records and unrecognized naming formats are independent. `needsRename` means the current name cannot be parsed using the staff convention; it is not proof of whether a rename happened historically. List indexed threads needing naming attention with `forestly_list_applicants(needsRename=true)`. To find threads absent from the index, paginate active and archived `discord_list_child_threads` under the application parent, then check their IDs. `forestly_get_applicant(refresh=true)` adds or refreshes a verified application thread without renaming it. New thread discovery still happens through archive sync; this change does not introduce a Gateway listener.

### Change tags on an existing forum post

Use `discord_update_thread` with `appliedTagIds` containing the complete desired tag set (maximum five unique IDs). Omit it to preserve tags; `[]` clears them. Read the post and its parent using `discord_get_channel` for current `applied_tags` and parent `available_tags`. The backend verifies the live parent is a forum/media channel and every requested tag belongs to it. Discord enforces permissions including moderated tags. Preview/expectedVersion covers current tags as well as thread state. An archived post must be explicitly reopened (`archived:false`) before or together with a tag update. This changes assigned tags, not the forum’s tag definitions.

### General Roblox API access

`roblox_api_request` exposes the configured `ROBLOX_ANALYTICS_API_KEY` to API operations without exposing the credential itself. Any path on `https://apis.roblox.com` is supported, including resources outside the specialized tool watchlists. The endpoint must support API-key authentication and the key must have its required resource permissions. This is not cookie/OAuth access, arbitrary-host HTTP, or a permission upgrade at Roblox.

All calls require owner `mcp:roblox:write`. Consult the official [API reference](https://create.roblox.com/docs/cloud/reference/domains/apis) before choosing a method/path/body. Supply query parameters as `{name,value}` entries (repeat names for repeated parameters). Optional API-specific headers support conditional requests and datastore metadata; credential and transport headers are managed by the backend. Bodies can be `jsonBody`, `rawBodyBase64`, or `multipart: {fields,files:[{field,filename,contentType,dataBase64}]}`. Omit content-type for multipart so the boundary is generated correctly. Raw bytes and file fields use base64, never a download URL.

`dryRun:true` validates local request shape without calling Roblox; it does not prove permission or preview upstream effects. `dryRun:false` executes. A reason is required for all requests. POST/PUT/PATCH/DELETE require a UUID requestId and persist intent before sending; retries with the identical ID/payload report the stored result without executing again. This also applies to read-like POST queries. GET/HEAD/OPTIONS do not create mutation audit entries. No method is automatically retried or redirected. Use `forestly_get_action_status` and direct resource reads to reconcile uncertain writes; a new ID is a new action.

Requests support up to 3 MiB of decoded body content, within the backend's 4.3 MB envelope. Responses are bounded to 1 MiB with explicit truncation; non-text bodies return base64. HTTP status, retry-after, location and body are returned; callers must follow pagination and asynchronous operation responses explicitly. `accepted` (202) means asynchronous acceptance, not completion. `complete` means a successful HTTP response, not independent business-state verification. The audit stores request metadata/hash and bounded response, not uploaded file bytes. The configured key is redacted from returned bodies. Authorization to use this capability never implies permission to perform unrelated changes.

### Discord member role management

Use `discord_list_roles(guildId)` for live role IDs/names/permission bits and Truboo manageability, and `discord_get_member_roles(guildId,userId)` to inspect a member. `discord_change_member_role` adds/removes one role using Discord's single-role PUT/DELETE endpoints, preserving unrelated roles. All servers use Truboo's token and require an explicit guild ID. These tools do not create, edit, reorder or delete role definitions.

Writes require owner `mcp:discord:write`, explicit user intent, requestId, reason and a dry-run preview. Execute with the returned expectedVersion and dryRun=false. The version covers current member roles, target role details and bot hierarchy. Managed/integration roles and @everyone are excluded; Truboo needs Manage Roles (or Administrator) and a role above the target. Role changes can grant/revoke channel access. No members are joined/invited or notified by these tools. Live Discord permissions remain authoritative; preview is not an atomic lock. The backend records intent before changing Discord, verifies resulting membership, and never repeats a request ID. Inspect member roles and forestly_get_action_status after uncertain outcomes.

### Pinned messages

`discord_list_pins` reads live channel/thread pins using `/channels/{id}/messages/pins`. Pass the exact `nextBefore` pin timestamp as `before` to continue, preserving channel/guild/limit (1–50). The backend verifies View Channel and Read Message History rather than interpreting a permission-filtered empty result as no pins. Results include links and Truboo's Pin Messages capability.

`discord_set_message_pin` accepts channelId/messageId, optional expected guildId, pinned=true/false, requestId, reason, and the standard dryRun/expectedVersion flow. It supports messages by any author. Pin Messages permission and live message identity/state are verified before mutation; the resulting pin state is read afterward. Other message contents are preserved, unchanged states do not issue a write, and uncertain requests never repeat automatically. Archived threads must explicitly be reopened first. Discord may emit a system pin notice. This does not highlight forum posts, manage a user's personal channel pins, or delete messages. Owner Discord write authorization is required; read access alone cannot mutate pins.

# Discord messages and file attachments through MCP

`discord_post_message` can post to any server message channel or existing thread accessible to the configured bot. Logs (`1306597648144531506`) remains the default only. The backend resolves the live channel identity before sending. Text, announcement, voice/stage text chat and existing public/private/announcement threads are supported. For forum/media channels, supply an existing post/thread ID, not the parent channel ID. Categories and DMs are not supported. This tool does not create threads, invite bots, join private threads or change permissions.

Owner OAuth scope `mcp:discord:write` remains required, separately from project/finance/Roblox scopes. Existing Discord write grants now cover the expanded destinations. A connection without that grant must authorize it. Refresh the connector's tool list if it still advertises logs-only posting. The configured bot must have the relevant Discord visibility, Send Messages/Send Messages in Threads and Attach Files permissions. Archive visibility does not grant those permissions.

## Inputs

- `channelId`: exact Discord channel or thread snowflake. Defaults to logs. Resolve IDs from archive channel listings or a Discord channel link; never invent an ID.
- `guildId`: optional expected server snowflake, checked against live channel identity. Pass the application server ID to select its separately configured application bot. Otherwise the primary bot is used. The bot can only post in servers where it is installed and permitted.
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

All mention pings remain disabled, including @everyone and role/user mentions. Replies and custom embeds are not part of this tool. Routine channel messages and attachments do not need a separate new permission scope beyond Discord write.

## Retry and audit behavior

Intent is persisted before the Discord POST. File metadata and SHA-256 hashes identify the exact request without storing base64 bytes in the activity log. Identical repeated IDs return the saved outcome; changed contents/destinations/files are rejected. Concurrent sends compete for the unique audit ID. No automatic external POST retries occur. Rate-limit rejections report `retryAfterSeconds`; wait before a new request. Network/5xx/response-verification failures remain uncertain. Inspect `forestly_get_action_status` and channel history before considering another send. A crash after send can leave `attempting` state.

Successful results include Discord message ID/link and uploaded attachment IDs/URLs. Archive ingestion will pick up messages only in configured archive guilds/channels; expanded write access does not expand archive scope. Bot tokens remain in Vercel. No database migration or new secret is required.

The backend permits up to 4,300,000 request bytes specifically for this write operation to accommodate base64 expansion within Vercel's 4.5 MB function payload limit. Other operations retain their 32 KiB input limit. Tool transport/client limits can be lower.

References: [Discord multipart uploads](https://docs.discord.com/developers/reference#uploading-files), [Discord messages](https://docs.discord.com/developers/resources/message), [Vercel function limits](https://vercel.com/docs/functions/limitations).

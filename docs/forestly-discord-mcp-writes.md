# Discord messages through MCP

`discord_post_message` uses the existing Vercel operations backend and Discord bot credential. Only guild `850543329037123585`, text channel `1306597648144531506` is approved. Both MCP input and backend validate the fixed destination; backend checks its live guild/type before any send. Archive visibility never grants posting permission.

Owner OAuth scope `mcp:discord:write` is required, separately from project, finance and Roblox permissions. Refresh the ChatGPT connector tool list and authorize the new Discord permission when prompted. Existing grants do not silently gain write access.

Input: `channelId` (defaults to logs), `content` (1–2000 characters), `requestId` (UUID), `reason`, `dryRun` (defaults true). Preview does not send or guarantee Send Messages permission. Set false to execute a user-requested message. No attachments, embeds, replies or mention pings in this slice.

Intent is persisted to the existing admin activity log before Discord POST. Repeated IDs with identical payload return the saved outcome; different payloads are rejected. Concurrent requests compete for the same unique audit ID. No automatic external POST retries. Rate-limit rejections report retryAfterSeconds; wait before a new request. Network/5xx/response-verification failures are uncertain, not assumed rollbacks. Use forestly_get_action_status and archive history before considering another send. A crash after send can leave attempting state and requires reconciliation. Successful replies include Discord message ID and link. Scheduled archive ingestion picks up sent messages.

Bot token stays in Vercel. No database migration or additional secret required. Test with previews; no live test message was posted during implementation.

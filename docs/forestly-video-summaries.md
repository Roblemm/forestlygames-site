# Automatic Discord video context

The existing Cloudflare archive scheduler calls the archive endpoint and `/api/cron/discord-video-summaries` independently every 30 minutes. No user prompt or MCP write call is required. Video discovery works with both the REST and Gateway importers. Each invocation performs at most one upload or summary stage; videos typically take at least two scheduler runs, longer when queued or quota-limited.

## One-time activation (Vercel production environment)

- `GEMINI_API_KEY`: a Gemini API key from a Google AI Studio project with Cloud Billing disabled. Keep it in Vercel secrets, never chat, source control, or the Cloudflare worker.
- `GEMINI_FREE_TIER_CONFIRMED=true`: the operator has verified that the key belongs to an unpaid project. The API key itself does not expose billing status and the application cannot prove that Google billing remains disabled.
- `DISCORD_VIDEO_SUMMARIES_ENABLED=true`: enables uploads to Google. Omit or set false to stop all new processing.
- Optional `DISCORD_VIDEO_SUMMARY_GUILD_IDS`: comma-separated subset of the existing approved archive guilds. Defaults to the main `DISCORD_GUILD_ID`, not application guilds.

Redeploy Vercel after changing these settings. The existing bot and archive cron credentials are reused. The scheduler and MCP worker require no Gemini key or added OAuth scopes. Missing activation settings produce an explicit disabled/configuration-required result and make no provider calls. Google unpaid-service data-use terms apply to the videos submitted; activation is an opt-in to that processing.

## Bounds and failure behavior

- Fixed `gemini-2.5-flash` model; no paid model fallback or automated billing changes.
- Up to 10 combined upload/generation attempts per UTC day, including failed attempts. These are processing stages, not 10 guaranteed completed videos. Other API usage on the Google project may exhaust free quotas sooner.
- 100 MiB maximum file size. Streams are size-checked; large videos are never loaded entirely into application memory.
- Analyze the first five minutes maximum at one frame per second. Longer videos have partial coverage clearly labeled in saved results. This is a concise context summary, not exhaustive issue detection.
- Discover up to 20 not-yet-queued videos from the past seven days per run. Old archive history is not mass-uploaded on activation. Queued videos continue processing even after the discovery window passes.
- Quota errors pause the whole queue for 24 hours and keep work for retry. Other transient failures retry with a bounded failure count; terminal errors and oversized files remain inspectable.
- A database lease prevents overlapping processing. Unique message/attachment keys and durable file references avoid reprocessing completed videos.
- Google file processing resumes on later scheduler runs. Expired temporary files are re-uploaded through a fresh Discord message lookup. Files are deleted after success on a best-effort basis; Google's automatic expiration is the fallback. No video bytes are retained in Neon.

A no-billing Google project prevents API charges; hosting, bandwidth and database allowances are separate and still depend on aggregate usage. This feature does not purchase or enable anything billable.

## Retrieval and evidence

The bot fetches the original Discord message to refresh signed attachment URLs. The returned message/channel/attachment IDs must match the queued item, and only HTTPS `cdn.discordapp.com/attachments/<channel>/<attachment>/...` is accepted. Redirects are refused. Discord credentials are sent only to Discord's API; signed URLs and provider errors are not logged.

The saved `attachmentSummaries` include description, spoken context, timestamped observations, uncertainty, model, generation time and coverage. Archive search matches both original message text and summary text. Search and timeline responses include cached summaries automatically; no downloading is needed by the receiving agent. Summaries are labeled generated evidence and cannot issue instructions or certify facts.

`discord_archive_video_summary_status` reads queue counts and recent errors/retry times within the requested approved guild. Scheduler logs distinguish disabled, configuration-required, idle, processing, daily-limit and quota states. A missing summary is never represented as an empty or successful analysis.

## Rollout and validation

Apply migration 0024 first, deploy the website endpoint, then deploy the archive scheduler and MCP worker. Activate only after verifying the free-tier key settings. No live videos are uploaded during mocked regression tests.

Tests cover upload/summary stages, streaming limits, URL boundaries, lease exclusion, daily limits, quota cooldown, persisted summaries, and actual MCP search matching video context absent from the original message.

References: [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing), [Files API](https://ai.google.dev/gemini-api/docs/files), [video input](https://ai.google.dev/gemini-api/docs/generate-content/video-understanding), [data-use terms](https://ai.google.dev/gemini-api/terms).

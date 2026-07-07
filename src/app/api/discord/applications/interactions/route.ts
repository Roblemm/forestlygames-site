import { after } from "next/server";
import nacl from "tweetnacl";

import {
  APPLICATION_DECLINE_MESSAGE,
  addUserToOpenApplicationThreads,
  fetchDiscordChannel,
  getApplicationBotEnv,
  hasApplicationReviewerRole,
  isThreadChannel,
  joinApplicationThreads,
  joinThread,
  planApplicationThreadUpdateFromCurrentName,
  planApplicationThreadUpdate,
  renameThread,
  removeUserFromApplicationThreads,
  resolveApplicationRole,
  resolveApplicantDisplayName,
  sendThreadMessage,
} from "@/server/discord/application-bot";

export const runtime = "nodejs";

const EPHEMERAL = 64;
const RESPONSE_CHANNEL_MESSAGE = 4;
const RESPONSE_DEFERRED_CHANNEL_MESSAGE = 5;

const BTN_SECONDARY = 2;
const BTN_SUCCESS = 3;
const BTN_DANGER = 4;
const PUBLIC_APPLICATION_ACTIONS = new Set(["rename", "rn", "accept", "decline", "queue"]);

type DiscordPayload = {
  content?: string;
  embeds?: DiscordEmbed[];
  components?: DiscordActionRow[];
  flags?: number;
};

type DiscordEmbed = {
  title?: string;
  description?: string;
  color?: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
};

type DiscordButton = {
  type: 2;
  style: number;
  label: string;
  custom_id: string;
  emoji?: { name: string };
};

type DiscordActionRow = {
  type: 1;
  components: DiscordButton[];
};

type DiscordInteraction = {
  type: number;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: {
    nick?: string | null;
    roles?: string[];
    user?: {
      id: string;
      username?: string;
      global_name?: string | null;
      bot?: boolean;
    };
  };
  user?: {
    id: string;
    username?: string;
    global_name?: string | null;
    bot?: boolean;
  };
  data?: {
    name?: string;
    custom_id?: string;
    options?: DiscordCommandOption[];
  };
};

type DiscordCommandOption = {
  name: string;
  type: number;
  value?: string | number | boolean;
  options?: DiscordCommandOption[];
};

function verifyRequest(publicKey: string, signature: string, timestamp: string, body: string): boolean {
  try {
    const pk = Buffer.from(publicKey, "hex");
    const sig = Buffer.from(signature, "hex");
    const msg = Buffer.concat([Buffer.from(timestamp), Buffer.from(body)]);
    return nacl.sign.detached.verify(msg, sig, pk);
  } catch {
    return false;
  }
}

function userId(interaction: DiscordInteraction): string | null {
  return interaction.member?.user?.id ?? interaction.user?.id ?? null;
}

function optionSubcommand(interaction: DiscordInteraction): {
  name: string;
  options: Record<string, string | number | boolean | undefined>;
} {
  const sub = interaction.data?.options?.[0];
  const options = Array.isArray(sub?.options)
    ? Object.fromEntries(sub.options.map((option) => [option.name, option.value]))
    : {};
  return { name: sub?.name ?? "", options };
}

function optionMap(interaction: DiscordInteraction): Record<string, string | number | boolean | undefined> {
  return Object.fromEntries((interaction.data?.options ?? []).map((option) => [option.name, option.value]));
}

function commandIntent(interaction: DiscordInteraction): {
  name: string;
  options: Record<string, string | number | boolean | undefined>;
} {
  const commandName = interaction.data?.name ?? "";
  if (commandName === "application") return optionSubcommand(interaction);
  return { name: commandName, options: optionMap(interaction) };
}

function optionBoolean(value: string | number | boolean | undefined): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

function optionNumber(value: string | number | boolean | undefined): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function plainResponse(content: string, opts: { public?: boolean } = {}): DiscordPayload {
  return opts.public ? { content } : { content, flags: EPHEMERAL };
}

function reviewerAttribution(interaction: DiscordInteraction): string {
  const uid = userId(interaction);
  return uid ? `Used by <@${uid}>.` : "Used by a reviewer.";
}

function publicActionResponse(interaction: DiscordInteraction, content: string): DiscordPayload {
  return plainResponse(`${content}\n${reviewerAttribution(interaction)}`, { public: true });
}

function isPublicApplicationAction(interaction: DiscordInteraction): boolean {
  if (interaction.type === 3) {
    const [, action] = (interaction.data?.custom_id ?? "").split(":");
    return PUBLIC_APPLICATION_ACTIONS.has(action);
  }

  const command = commandIntent(interaction);
  return PUBLIC_APPLICATION_ACTIONS.has(command.name);
}

function button(opts: { id: string; label: string; emoji?: string; style?: number }): DiscordButton {
  return {
    type: 2,
    style: opts.style ?? BTN_SECONDARY,
    label: opts.label,
    custom_id: opts.id,
    ...(opts.emoji ? { emoji: { name: opts.emoji } } : {}),
  };
}

function row(...components: DiscordButton[]): DiscordActionRow {
  return { type: 1, components };
}

function reviewPanelPayload(): DiscordPayload {
  return {
    embeds: [
      {
        title: "Application Review",
        description: "Use these buttons inside an applicant thread to update its thread name.",
        color: 0x5fca94,
        fields: [
          { name: "Tier", value: "💎 Tier 1 · ⭐ Tier 2 · 🟠 Tier 3" },
          { name: "Rating", value: "Rate 1-10. Rating and tier preserve the applicant and role already in the thread name." },
          { name: "Accept", value: "Renames with ✅. It does not send a message or close the thread." },
          { name: "Decline", value: "Sends the decline message and renames with ❌. It does not close the thread." },
        ],
      },
    ],
    components: [
      row(
        button({ id: "app:tier:1", label: "Tier 1", emoji: "💎" }),
        button({ id: "app:tier:2", label: "Tier 2", emoji: "⭐" }),
        button({ id: "app:tier:3", label: "Tier 3", emoji: "🟠" }),
        button({ id: "app:rename", label: "Rename", emoji: "🔵" }),
        button({ id: "app:accept", label: "Accept", emoji: "✅", style: BTN_SUCCESS }),
      ),
      row(
        button({ id: "app:rate:1", label: "1" }),
        button({ id: "app:rate:2", label: "2" }),
        button({ id: "app:rate:3", label: "3" }),
        button({ id: "app:rate:4", label: "4" }),
        button({ id: "app:rate:5", label: "5" }),
      ),
      row(
        button({ id: "app:rate:6", label: "6" }),
        button({ id: "app:rate:7", label: "7" }),
        button({ id: "app:rate:8", label: "8" }),
        button({ id: "app:rate:9", label: "9" }),
        button({ id: "app:rate:10", label: "10" }),
      ),
      row(
        button({ id: "app:queue", label: "Queue", emoji: "📁" }),
        button({ id: "app:decline", label: "Decline", emoji: "❌", style: BTN_DANGER }),
      ),
    ],
    flags: EPHEMERAL,
  };
}

async function sendFollowup(applicationId: string, token: string, payload: DiscordPayload): Promise<void> {
  const body: DiscordPayload & { allowed_mentions: { parse: string[] } } = {
    ...payload,
    allowed_mentions: { parse: [] },
  };

  const res = await fetch(`https://discord.com/api/v10/webhooks/${applicationId}/${token}/messages/@original`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    console.error("[application bot followup]", res.status, await res.text().catch(() => ""));
  }
}

async function handleApplicationCommand(interaction: DiscordInteraction): Promise<DiscordPayload> {
  const env = getApplicationBotEnv();
  if (!env.token || !env.guildId) {
    return plainResponse("Application bot env is missing `APPLICATION_BOT_TOKEN` or `APPLICATION_GUILD_ID`.");
  }

  const guildId = interaction.guild_id ?? env.guildId;
  const channelId = interaction.channel_id;
  const command = commandIntent(interaction);

  if (command.name === "panel") {
    return reviewPanelPayload();
  }

  if (command.name === "join_threads") {
    const includeArchived = optionBoolean(command.options.include_archived);
    const result = await joinApplicationThreads(env.threadsChannelId, {
      token: env.token,
      guildId: env.guildId,
      includeArchived,
    });
    return plainResponse(
      `Joined application threads in <#${env.threadsChannelId}>.\nScope: ${includeArchived ? "active and archived" : "active only"}\nScanned: ${result.scanned}\nJoined: ${result.joined}\nFailed: ${result.failed}`,
    );
  }

  if (command.name === "add_to_open_threads") {
    const selectedUserId = String(command.options.user ?? "").trim();
    if (!selectedUserId) {
      return plainResponse("Choose a user to add to the open application threads.");
    }

    const result = await addUserToOpenApplicationThreads(env.threadsChannelId, selectedUserId, {
      token: env.token,
      guildId: env.guildId,
    });
    return plainResponse(
      `Added <@${selectedUserId}> to open application threads in <#${env.threadsChannelId}>.\nScanned: ${result.scanned}\nAdded: ${result.added}\nFailed: ${result.failed}`,
    );
  }

  if (command.name === "remove_from_threads") {
    const selectedUserId = String(command.options.user ?? "").trim();
    if (!selectedUserId) {
      return plainResponse("Choose a user to remove from the application threads.");
    }

    const includeArchived = command.options.include_archived == null ? true : optionBoolean(command.options.include_archived);
    const result = await removeUserFromApplicationThreads(env.threadsChannelId, selectedUserId, {
      token: env.token,
      guildId: env.guildId,
      includeArchived,
    });
    return plainResponse(
      `Removed <@${selectedUserId}> from application threads in <#${env.threadsChannelId}>.\nScope: ${includeArchived ? "active and archived" : "active only"}\nScanned: ${result.scanned}\nRemoved: ${result.removed}\nFailed: ${result.failed}`,
    );
  }

  if (!["rename", "rn", "accept", "decline", "queue", "rate", "tier", "review"].includes(command.name)) {
    return plainResponse(
      "Unknown application command. Use `/rename`, `/rn`, `/accept`, `/decline`, `/queue`, `/rate`, `/tier`, `/review`, `/panel`, `/join_threads`, `/add_to_open_threads`, or `/remove_from_threads`.",
    );
  }

  if (!channelId) {
    return plainResponse("Discord did not include a channel id for this command.");
  }

  const channel = await fetchDiscordChannel(channelId, { token: env.token });
  if (!isThreadChannel(channel)) {
    return plainResponse("Run this command inside the applicant thread you want to update.");
  }

  await joinThread(channelId, { token: env.token });

  const actionName = command.name === "rn" ? "rename" : command.name;
  if (["accept", "decline", "queue", "rate", "tier", "review"].includes(actionName)) {
    const plan = planApplicationThreadUpdateFromCurrentName({
      action: actionName as "accept" | "decline" | "queue" | "rate" | "tier" | "review",
      currentThreadName: channel.name,
      rating: optionNumber(command.options.score),
      tier: optionNumber(command.options.tier),
    });

    if (plan.sendDeclineMessage) {
      await sendThreadMessage(channelId, APPLICATION_DECLINE_MESSAGE, { token: env.token });
    }

    await renameThread(channelId, plan.newName, { token: env.token });
    if (actionName === "accept") return publicActionResponse(interaction, `Accepted and renamed this thread as \`${plan.newName}\`.`);
    if (actionName === "decline") {
      return publicActionResponse(interaction, `Declined and renamed this thread as \`${plan.newName}\`. The thread was left open.`);
    }
    if (actionName === "queue") return publicActionResponse(interaction, `Queued and renamed this thread as \`${plan.newName}\`.`);
    return plainResponse(`Updated this thread to \`${plan.newName}\`.`);
  }

  const displayName =
    await resolveApplicantDisplayName({
      guildId,
      channelId,
      commandMember: interaction.member ?? null,
      token: env.token,
    });
  const role = await resolveApplicationRole({
    channelId,
    currentThreadName: channel.name,
    displayName,
    explicitRole: String(command.options.role ?? "").trim(),
    token: env.token,
  });
  const plan = planApplicationThreadUpdate({
    action: actionName as "rename" | "accept" | "decline" | "queue" | "rate" | "tier" | "review",
    currentThreadName: channel.name,
    displayName,
    role,
    rating: optionNumber(command.options.score),
    tier: optionNumber(command.options.tier),
  });

  if (plan.sendDeclineMessage) {
    await sendThreadMessage(channelId, APPLICATION_DECLINE_MESSAGE, { token: env.token });
  }

  await renameThread(channelId, plan.newName, { token: env.token });
  if (actionName === "rename") return publicActionResponse(interaction, `Renamed this thread as \`${plan.newName}\`.`);
  if (actionName === "accept") return publicActionResponse(interaction, `Accepted and renamed this thread as \`${plan.newName}\`.`);
  if (actionName === "decline") return publicActionResponse(interaction, `Declined and renamed this thread as \`${plan.newName}\`. The thread was left open.`);
  if (actionName === "queue") return publicActionResponse(interaction, `Queued and renamed this thread as \`${plan.newName}\`.`);
  return plainResponse(`Updated this thread to \`${plan.newName}\`.`);
}

async function handleApplicationButton(interaction: DiscordInteraction): Promise<DiscordPayload> {
  const raw = interaction.data?.custom_id ?? "";
  const [, action, value] = raw.split(":");
  if (!raw.startsWith("app:")) return plainResponse("That button is not recognized.");

  const options: Record<string, string | number | boolean | undefined> = {};
  if (action === "rate") options.score = Number(value);
  if (action === "tier") options.tier = Number(value);

  return handleApplicationCommand({
    ...interaction,
    type: 2,
    data: { name: action, options: Object.entries(options).map(([name, optionValue]) => ({ name, type: 4, value: optionValue })) },
  });
}

function isAuthorizedReviewer(interaction: DiscordInteraction, adminUserIds: Set<string>): boolean {
  const uid = userId(interaction);
  if (uid && adminUserIds.has(uid)) return true;
  return hasApplicationReviewerRole(interaction.member?.roles);
}

export async function POST(request: Request) {
  const env = getApplicationBotEnv();
  if (!env.publicKey) {
    return new Response("Missing APPLICATION_PUBLIC_KEY", { status: 500 });
  }
  if (!env.applicationId) {
    return new Response("Missing APPLICATION_APPLICATION_ID", { status: 500 });
  }

  const signature = request.headers.get("x-signature-ed25519");
  const timestamp = request.headers.get("x-signature-timestamp");
  if (!signature || !timestamp) {
    return new Response("Missing signature", { status: 401 });
  }

  const body = await request.text();
  if (!verifyRequest(env.publicKey, signature, timestamp, body)) {
    return new Response("Invalid signature", { status: 401 });
  }

  const interaction = JSON.parse(body) as DiscordInteraction;

  if (interaction.type === 1) {
    return Response.json({ type: 1 });
  }

  if (!isAuthorizedReviewer(interaction, env.adminUserIds)) {
    return Response.json({
      type: RESPONSE_CHANNEL_MESSAGE,
      data: plainResponse("You do not have permission to use the application review bot."),
    });
  }

  if (interaction.type === 3) {
    after(async () => {
      let payload: DiscordPayload;
      try {
        payload = await handleApplicationButton(interaction);
      } catch (error) {
        console.error("[application bot button]", error);
        payload = plainResponse("The application button failed. Check the app server logs for details.");
      }
      await sendFollowup(env.applicationId, interaction.token, payload);
    });

    return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: isPublicApplicationAction(interaction) ? {} : { flags: EPHEMERAL } });
  }

  if (
    interaction.type !== 2 ||
    ![
      "application",
      "rename",
      "rn",
      "accept",
      "decline",
      "queue",
      "rate",
      "tier",
      "review",
      "panel",
      "join_threads",
      "add_to_open_threads",
      "remove_from_threads",
    ].includes(interaction.data?.name ?? "")
  ) {
    return Response.json({
      type: RESPONSE_CHANNEL_MESSAGE,
      data: plainResponse("This endpoint only handles application review commands."),
    });
  }

  after(async () => {
    let payload: DiscordPayload;
    try {
      payload = await handleApplicationCommand(interaction);
    } catch (error) {
      console.error("[application bot command]", error);
      payload = plainResponse("The application command failed. Check the app server logs for details.");
    }
    await sendFollowup(env.applicationId, interaction.token, payload);
  });

  return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: isPublicApplicationAction(interaction) ? {} : { flags: EPHEMERAL } });
}

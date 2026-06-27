import { after } from "next/server";
import nacl from "tweetnacl";

import {
  APPLICATION_DECLINE_MESSAGE,
  archiveThread,
  buildApplicationThreadName,
  fetchDiscordChannel,
  getApplicationBotEnv,
  isThreadChannel,
  joinApplicationThreads,
  joinThread,
  renameThread,
  resolveApplicantDisplayName,
  sendThreadMessage,
} from "@/server/discord/application-bot";

export const runtime = "nodejs";

const EPHEMERAL = 64;
const RESPONSE_CHANNEL_MESSAGE = 4;
const RESPONSE_DEFERRED_CHANNEL_MESSAGE = 5;

type DiscordPayload = {
  content?: string;
  flags?: number;
};

type DiscordInteraction = {
  type: number;
  token: string;
  guild_id?: string;
  channel_id?: string;
  member?: {
    nick?: string | null;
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
    options?: DiscordCommandOption[];
  };
};

type DiscordCommandOption = {
  name: string;
  type: number;
  value?: string | number;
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
  options: Record<string, string | number | undefined>;
} {
  const sub = interaction.data?.options?.[0];
  const options = Array.isArray(sub?.options)
    ? Object.fromEntries(sub.options.map((option) => [option.name, option.value]))
    : {};
  return { name: sub?.name ?? "", options };
}

function plainResponse(content: string): DiscordPayload {
  return { content, flags: EPHEMERAL };
}

async function sendFollowup(applicationId: string, token: string, payload: DiscordPayload): Promise<void> {
  const res = await fetch(`https://discord.com/api/v10/webhooks/${applicationId}/${token}/messages/@original`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, flags: payload.flags ?? EPHEMERAL, allowed_mentions: { parse: [] } }),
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
  const sub = optionSubcommand(interaction);

  if (sub.name === "join_threads") {
    const result = await joinApplicationThreads(env.threadsChannelId, { token: env.token });
    return plainResponse(
      `Joined application threads in <#${env.threadsChannelId}>.\nScanned: ${result.scanned}\nJoined or already accessible: ${result.joined}`,
    );
  }

  if (sub.name !== "rename" && sub.name !== "decline") {
    return plainResponse("Unknown `/application` subcommand. Use `rename`, `decline`, or `join_threads`.");
  }

  if (!channelId) {
    return plainResponse("Discord did not include a channel id for this command.");
  }

  const role = String(sub.options.role ?? "").trim();
  if (!role) {
    return plainResponse("Please provide the role the applicant is applying for.");
  }

  const channel = await fetchDiscordChannel(channelId, { token: env.token });
  if (!isThreadChannel(channel)) {
    return plainResponse("Run this command inside the applicant thread you want to update.");
  }

  await joinThread(channelId, { token: env.token });

  const displayName = await resolveApplicantDisplayName({
    guildId,
    channelId,
    commandMember: interaction.member ?? null,
    token: env.token,
  });
  const newName = buildApplicationThreadName({
    status: sub.name === "decline" ? "declined" : "renamed",
    displayName,
    role,
  });

  if (sub.name === "decline") {
    await sendThreadMessage(channelId, APPLICATION_DECLINE_MESSAGE, { token: env.token });
    await renameThread(channelId, newName, { token: env.token });
    await archiveThread(channelId, { token: env.token });
    return plainResponse(`Declined, renamed, and closed this thread as \`${newName}\`.`);
  }

  await renameThread(channelId, newName, { token: env.token });
  return plainResponse(`Renamed this thread to \`${newName}\`.`);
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

  const uid = userId(interaction);
  if (env.adminUserIds.size > 0 && (!uid || !env.adminUserIds.has(uid))) {
    return Response.json({
      type: RESPONSE_CHANNEL_MESSAGE,
      data: plainResponse("You are not on the application bot admin allowlist."),
    });
  }

  if (interaction.type !== 2 || interaction.data?.name !== "application") {
    return Response.json({
      type: RESPONSE_CHANNEL_MESSAGE,
      data: plainResponse("This endpoint only handles `/application` slash commands."),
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

  return Response.json({ type: RESPONSE_DEFERRED_CHANNEL_MESSAGE, data: { flags: EPHEMERAL } });
}

import { discordChannelAccessInput } from "../../lib/discord-mcp-contract";

type Role = { id: string; name?: string; permissions: string };
type Member = { user: { id: string; username?: string; global_name?: string }; nick?: string; roles: string[] };
type Channel = { id: string; guild_id?: string; type: number; name?: string; parent_id?: string; permission_overwrites?: { id: string; type: number; allow: string; deny: string }[]; thread_metadata?: { archived?: boolean; locked?: boolean } };
const VIEW = BigInt(1) << BigInt(10), HISTORY = BigInt(1) << BigInt(16), ADMIN = BigInt(1) << BigInt(3), MANAGE_THREADS = BigInt(1) << BigInt(34);
export function channelPermissions(guildId: string, ownerId: string, member: Member, roles: Role[], channel: Channel) {
  if (member.user.id === ownerId) return { elevated: true, bits: VIEW | HISTORY | MANAGE_THREADS };
  let bits = roles.filter(r => r.id === guildId || member.roles.includes(r.id)).reduce((n, r) => n | BigInt(r.permissions), BigInt(0));
  if (bits & ADMIN) return { elevated: true, bits: VIEW | HISTORY | MANAGE_THREADS };
  const overwrites = channel.permission_overwrites ?? [];
  const everyone = overwrites.find(o => o.id === guildId && o.type === 0);
  if (everyone) bits = (bits & ~BigInt(everyone.deny)) | BigInt(everyone.allow);
  let allow = BigInt(0), deny = BigInt(0);
  for (const o of overwrites.filter(o => o.type === 0 && member.roles.includes(o.id))) { allow |= BigInt(o.allow); deny |= BigInt(o.deny); }
  bits = (bits & ~deny) | allow;
  const personal = overwrites.find(o => o.type === 1 && o.id === member.user.id);
  if (personal) bits = (bits & ~BigInt(personal.deny)) | BigInt(personal.allow);
  return { elevated: false, bits };
}
export async function getDiscordChannelAccess(input: unknown, dependencies?: { fetcher: typeof fetch; token: string; deadline?: number }) {
  const a = discordChannelAccessInput.parse(input);
  const token = dependencies?.token ?? (a.guildId && a.guildId === process.env.APPLICATION_GUILD_ID?.trim() ? process.env.APPLICATION_BOT_TOKEN : process.env.DISCORD_BOT_TOKEN)?.trim();
  if (!token) throw new Error("Discord bot is not configured.");
  const fetcher = dependencies?.fetcher ?? fetch;
  const deadline = Math.min(Date.now() + 30000, dependencies?.deadline ?? Infinity);
  async function read<T = Channel & Member & { owner_id: string; code?: number; user_id?: string }>(path: string): Promise<{ ok: boolean; status: number; data: T }> {
    try {
      if (Date.now() >= deadline) return {ok:false,status:0,data:null as T};
      const r = await fetcher(`https://discord.com/api/v10${path}`, { headers: { authorization: `Bot ${token}` }, redirect: "error", signal: AbortSignal.timeout(Math.max(1, Math.min(8000, deadline-Date.now()))) });
      return { ok: r.ok, status: r.status, data: await r.json() };
    } catch { return { ok: false, status: 0, data: null as T }; }
  }
  const live = await read(`/channels/${a.channelId}`);
  if (!live.ok) throw new Error(`Cannot inspect Discord channel (HTTP ${live.status || "unavailable"}); access is unknown.`);
  const channel = live.data as Channel;
  if (channel.id !== a.channelId || !channel.guild_id || (a.guildId && a.guildId !== channel.guild_id)) throw new Error("Server/channel identity mismatch or unsupported DM.");
  const guildId = channel.guild_id, thread = [10,11,12].includes(channel.type);
  const [guildResult, roleResult, parentResult] = await Promise.all([read(`/guilds/${guildId}`), read<Role[]>(`/guilds/${guildId}/roles`), thread ? read(`/channels/${channel.parent_id}`) : Promise.resolve(live)]);
  if (!guildResult.ok || !roleResult.ok || !parentResult.ok) throw new Error("Cannot read server roles/parent permissions; access is unknown.");
  const parent = parentResult.data as Channel;
  if (guildResult.data.id !== guildId || parent.guild_id !== guildId || (thread && parent.id !== channel.parent_id)) throw new Error("Discord permission source identity mismatch.");
  if (!Array.isArray(parent.permission_overwrites) || !Array.isArray(roleResult.data) || typeof guildResult.data.owner_id !== "string") throw new Error("Incomplete Discord permission data; access is unknown.");
  const roles = roleResult.data;
  let members: Member[] = [], listingError: string | null = null, nextAfter: string | null = null;
  const results: Array<Record<string, unknown>> = [];
  if (a.userIds) {
    for (const id of [...new Set(a.userIds)]) {
      const r = await read(`/guilds/${guildId}/members/${id}`);
      if (r.ok && r.data.user?.id === id) members.push(r.data);
      else results.push({ userId: id, canView: r.status === 404 && r.data?.code === 10007 ? false : null, threadMember: null, safeToMentionWithoutAdding: false, reason: r.status === 404 && r.data?.code === 10007 ? "not_a_server_member" : "member_lookup_unavailable" });
    }
  } else {
    const r = await read(`/guilds/${guildId}/members?limit=${a.limit}${a.after ? `&after=${a.after}` : ""}`);
    if (r.ok && Array.isArray(r.data)) { members = r.data; if (members.length === a.limit) nextAfter = members.at(-1)?.user.id ?? null; }
    else listingError = "Server member listing unavailable; GUILD_MEMBERS privileged intent may be required. Supply userIds for targeted checks.";
  }
  let threadMembers: Set<string> | null = null, threadMembersComplete = false;
  if (thread) {
    const r = await read(`/channels/${a.channelId}/thread-members?with_member=true&limit=100`);
    if (r.ok && Array.isArray(r.data)) { threadMembers = new Set(r.data.map((m: {user_id: string}) => m.user_id)); threadMembersComplete = r.data.length < 100; }
  }
  for (const member of members) {
    let joined: boolean | null = thread ? threadMembers?.has(member.user.id) ? true : threadMembersComplete ? false : null : null;
    if (thread && joined === null && a.userIds) {
      const r = await read(`/channels/${a.channelId}/thread-members/${member.user.id}`);
      if (r.ok && r.data.user_id === member.user.id) joined = true;
      else if (r.status === 404 && r.data?.code === 10007) joined = false;
    }
    const {bits,elevated} = channelPermissions(guildId, guildResult.data.owner_id, member, roles, parent);
    const parentVisible = (bits & VIEW) !== BigInt(0);
    const privateBypass = elevated || (bits & MANAGE_THREADS) !== BigInt(0);
    const canView = !parentVisible ? false : channel.type === 12 && !privateBypass ? joined : true;
    results.push({userId:member.user.id,username:member.user.username,displayName:member.nick ?? member.user.global_name ?? member.user.username,
      roleIds:member.roles,canView,canReadHistory:canView === null ? null : canView && (bits & HISTORY) !== BigInt(0),
      threadMember:joined,privateThreadModeratorAccess:thread && channel.type === 12 && parentVisible && privateBypass,
      safeToMentionWithoutAdding:canView === true && (!thread || joined === true),
      reason:!parentVisible ? "parent_or_channel_view_denied" : canView === null ? "private_thread_membership_unknown" : canView === false ? "not_a_private_thread_member" : thread && joined !== true ? "can_view_but_not_confirmed_joined" : "access_confirmed"});
  }
  return {channelId:a.channelId,guildId,channelName:channel.name,channelType:channel.type,parentChannelId:channel.parent_id ?? null,isThread:thread,isPrivateThread:channel.type===12,
    archived:channel.thread_metadata?.archived ?? false,locked:channel.thread_metadata?.locked ?? false,checkedAt:new Date().toISOString(),users:results,
    nextAfter,hasMore:nextAfter!==null,coverage:a.userIds ? "requested_users_only" : "server_member_page",listingError,
    threadMembersComplete:thread ? threadMembersComplete : null,
    instruction:"Read-only snapshot; no members are added, joined or notified. Thread membership is distinct from permission to view. Use exact userIds before mentioning; do not mention users with safeToMentionWithoutAdding=false, and do not use role mentions in threads. null means unknown, never allowed. This is not an atomic guarantee against later permission changes. To request a real user ping, include its ID in discord_post_message.allowedUserMentions and <@USER_ID> in content; omission keeps pings disabled."};
}

import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { actionStatusInput, groupRoleChangeInput } from "../lib/forestly-ops-contract";
import { getOpsGroupMember, requestRoblox, type RobloxMember, type RobloxRole } from "../lib/roblox/ops-access";

export async function getOpsAction(input: unknown) {
  const a = actionStatusInput.parse(input);
  const rows = await getDb().execute(sql`select id,event_type,summary,target_type,target_id,before,after,metadata,created_at from admin_activity_log where id=${a.requestId}::uuid`);
  return { action: rows.rows[0] ?? null };
}

/** Persist intent before the external write. An interrupted write is never silently repeated. */
export async function changeOpsGroupRole(input: unknown) {
  const a = groupRoleChangeInput.parse(input);
  const payload = JSON.stringify(a);
  if (!a.dryRun) {
    const prior = await getDb().execute<{ matches: boolean; metadata: { state?: string }; after: unknown }>(sql`select event_type='mcp.roblox.role' and metadata->'request'=${payload}::jsonb as matches,metadata,after from admin_activity_log where id=${a.requestId}::uuid`);
    if (prior.rows.length) {
      if (!prior.rows[0].matches) throw new Error("Request ID was already used for a different operation.");
      return { replayed: true, state: prior.rows[0].metadata.state, member: prior.rows[0].after, requestId: a.requestId, instruction: "If state is uncertain or attempting, read the membership before considering another change. This request will not execute again." };
    }
  }
  const { member } = await getOpsGroupMember({ groupId: a.groupId, userId: a.userId });
  const roles = [...member.roles].sort();
  if (JSON.stringify(roles) !== JSON.stringify([...new Set(a.expectedRoles)].sort())) throw new Error("Membership roles changed. Read the member again before changing roles.");
  const rolePath = `groups/${a.groupId}/roles/${a.roleId}`;
  const role = await requestRoblox<RobloxRole>(`/cloud/v2/${rolePath}`, {}, Date.now() + 10000);
  if (role.path !== rolePath || typeof role.rank !== "number" || role.rank <= 0 || role.rank >= 255) throw new Error("Guest and owner roles cannot be changed through this tool.");
  const desiredRoles = a.action === "assign" ? [...new Set([...roles, rolePath])].sort() : roles.filter(r => r !== rolePath);
  const unchanged = JSON.stringify(roles) === JSON.stringify(desiredRoles);
  const preview = { groupId: a.groupId, userId: a.userId, action: a.action, role: { path: role.path, name: role.displayName, rank: role.rank }, beforeRoles: roles, desiredRoles, unchanged };
  if (a.dryRun) return { dryRun: true, ...preview, instruction: "Review the target user and role. Execute the identical request with dryRun=false only for an explicitly requested change. Roblox enforces key permissions and role hierarchy; preview does not prove write access." };
  const inserted = await getDb().execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,metadata)
    values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner','mcp.roblox.role',${a.reason},'roblox_membership',${`groups/${a.groupId}/memberships/${a.userId}`},${JSON.stringify(member)}::jsonb,jsonb_build_object('request',${payload}::jsonb,'state','attempting','preview',${JSON.stringify(preview)}::jsonb)) on conflict(id) do nothing returning id`);
  if (!inserted.rows.length) throw new Error("Request is already being processed. Read forestly_get_action_status.");
  try {
    // No automatic network retry: a timeout can occur after Roblox has committed the change.
    const after = unchanged ? member : await requestRoblox<RobloxMember>(`/cloud/v2/groups/${a.groupId}/memberships/${a.userId}:${a.action}Role`, { method: "POST", body: JSON.stringify({ role: rolePath }) }, Date.now() + 10000, false);
    if (after.user !== `users/${a.userId}` || !Array.isArray(after.roles) || (after.roles.includes(rolePath) !== (a.action === "assign"))) throw new Error("Roblox result could not be verified.");
    await getDb().execute(sql`update admin_activity_log set after=${JSON.stringify(after)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
    return { requestId: a.requestId, state: "complete", ...preview, member: after };
  } catch (error) {
    // Roblox and Postgres cannot commit atomically. Preserve ambiguity instead of claiming rollback.
    await getDb().execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);
    const detail = error instanceof Error && error.message.startsWith("Roblox") ? error.message : "Unable to verify the result.";
    throw new Error(`${detail} Role change outcome is uncertain. Read the member and action status before retrying; this request ID will not execute twice.`);
  }
}

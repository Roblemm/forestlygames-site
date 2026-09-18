import type { OpsAuth } from "./ops-tools";

export const writeScopes = ["mcp:write", "mcp:finance:write", "mcp:roblox:write", "mcp:discord:write"] as const;
export const toolAuth = (scopes: readonly string[] = ["mcp:read"]) => ({ _meta: { securitySchemes: [{ type: "oauth2", scopes: [...scopes] }] } });

export function permissionResult(auth: OpsAuth, requested: readonly string[]) {
  if (auth.userId !== "forestly-owner") return { isError: true, content: [{ type: "text" as const, text: "Owner authorization required." }] };
  const missing = requested.filter(scope => !auth.scopes?.includes(scope));
  if (!missing.length) return null;
  return { isError: true, content: [{ type: "text" as const, text: "Authorize the requested Forestly permissions to continue. No records have been changed." }],
    _meta: { "mcp/www_authenticate": [`Bearer error="insufficient_scope", error_description="Authorize Forestly write permissions", scope="${[...new Set([...(auth.scopes ?? []), ...requested])].join(" ")}", resource_metadata="https://forestly-discord-mcp.littleahonsi.workers.dev/.well-known/oauth-protected-resource"`] } };
}

const scopes: Record<string, string> = {
  discord_set_message_pin:"mcp:discord:write",
  discord_change_member_role:"mcp:discord:write",
  roblox_api_request:"mcp:roblox:write",
  discord_update_thread:"mcp:discord:write",forestly_review_applicant:"mcp:discord:write",forestly_add_applicant_note:"mcp:discord:write",
  discord_add_reaction:"mcp:discord:write",
  discord_edit_message: "mcp:discord:write",
  discord_delete_message: "mcp:discord:write",
  discord_create_thread: "mcp:discord:write",
  discord_post_message: "mcp:discord:write",
  forestly_delete_payment:"mcp:finance:write",
  forestly_create_commitment:"mcp:finance:write",forestly_update_commitment:"mcp:finance:write",forestly_delete_commitment:"mcp:finance:write",forestly_write_resources:"mcp:finance:write",forestly_write_accounts:"mcp:finance:write",forestly_write_funding_sources:"mcp:finance:write",
  forestly_update_project_state: "mcp:write",
  forestly_write_payment: "mcp:finance:write",
  roblox_change_group_role: "mcp:roblox:write",
};

/** Preserve JSON-RPC auth errors before validation; ChatGPT needs tool-result OAuth metadata. */
export async function writeScopeChallenge(request: Request, auth: OpsAuth): Promise<Response | null> {
  if (request.method !== "POST") return null;
  let body: { id?: string | number; method?: string; params?: { name?: string } };
  try { body = await request.clone().json(); } catch { return null; }
  const name = body?.params?.name;
  if (body?.method !== "tools/call" || typeof name !== "string" || !Object.hasOwn(scopes, name)) return null;
  const result = permissionResult(auth, [scopes[name]]);
  if (!result) return null;
  // A JSON-RPC tool error, rather than a bare HTTP 403, lets ChatGPT open OAuth UI.
  return Response.json({ jsonrpc: "2.0", id: body.id ?? null, result }, { headers: { "cache-control": "no-store" } });
}


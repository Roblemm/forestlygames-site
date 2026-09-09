import type { OpsAuth } from "./ops-tools";

const scopes: Record<string, string> = {
  forestly_update_project_state: "mcp:write",
  forestly_write_payment: "mcp:finance:write",
  roblox_change_group_role: "mcp:roblox:write",
};

/** MCP clients need a transport-level challenge to initiate OAuth permission upgrades. */
export async function writeScopeChallenge(request: Request, auth: OpsAuth): Promise<Response | null> {
  if (request.method !== "POST") return null;
  let body: { method?: string; params?: { name?: string } };
  try { body = await request.clone().json(); } catch { return null; }
  const name = body?.params?.name;
  if (body?.method !== "tools/call" || typeof name !== "string" || !Object.hasOwn(scopes, name)) return null;
  if (auth.userId !== "forestly-owner") return Response.json({ error: "Owner authorization required" }, { status: 403 });
  const scope = scopes[name];
  if (auth.scopes?.includes(scope)) return null;
  return Response.json({ error: "insufficient_scope", requiredScope: scope }, { status: 403, headers: {
    "cache-control": "no-store",
    "WWW-Authenticate": `Bearer error="insufficient_scope", scope="${scope}", resource_metadata="https://forestly-discord-mcp.littleahonsi.workers.dev/.well-known/oauth-protected-resource"`,
  } });
}

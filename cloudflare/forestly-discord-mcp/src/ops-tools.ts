import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { projectsInput, expensesInput, paymentsInput, analyticsInput, analyticsMetrics, projectUpdateInput, groupInput, forestlyGroups } from "../../../src/lib/forestly-ops-contract";

export type OpsEnv = { MCP_OPS_READ_SECRET?: string; MCP_OPS_WRITE_SECRET?: string };
export type OpsAuth = { userId?: string; scopes?: string[] };
const output = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: { data } });
export function registerOpsTools(server: McpServer, env: OpsEnv, auth: OpsAuth) {
  const writeAllowed = auth.userId === "forestly-owner" && auth.scopes?.includes("mcp:write") === true;
  async function call(operation: string, input: unknown, write = false) {
    if (write && !writeAllowed) throw new Error("Reconnect and explicitly authorize mcp:write to change operational records. Existing read-only grants cannot write.");
    const secret = write ? env.MCP_OPS_WRITE_SECRET : env.MCP_OPS_READ_SECRET;
    if (!secret) throw new Error("Forestly operations backend is not configured.");
    const r = await fetch("https://www.forestlygames.com/api/mcp/ops", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify({ operation, input }), redirect: "error", signal: AbortSignal.timeout(45000) });
    const result = await r.json() as { data?: unknown; error?: string };
    if (!r.ok) throw new Error(result.error ?? `Operations backend returned HTTP ${r.status}.`);
    return output(result.data);
  }
  const read = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
  server.registerTool("forestly_capabilities", { description: "Available operations and this OAuth connection's write authorization. Analytics can fail independently at Roblox; this is not an assertion that every metric has data.", inputSchema: z.object({}), annotations: read }, async () => output({ analyticsMetrics, groupReads: forestlyGroups, projectWritesAuthorized: writeAllowed, financeWrites: false, groupRoleWrites: false, backendConfigured: Boolean(env.MCP_OPS_READ_SECRET), projectWriteFields: ["projectLead", "targetDeadline", "lastUpdate", "priority"] }));
  server.registerTool("forestly_list_projects", { description: "Read actual Neon projects, owners, deadlines, status and notes. updatedAt is the concurrency token for updates. Paginate with nextAfterId.", inputSchema: projectsInput, annotations: read }, a => call("projects", a));
  server.registerTool("forestly_get_expenses", { description: "Explain recorded spend versus pending payments by project, studio and native currency in a date range. Never add different currencies together. End date is exclusive; drill down with list_payments.", inputSchema: expensesInput, annotations: read }, a => call("expenses", a));
  server.registerTool("forestly_list_payments", { description: "Read payment evidence, recipient, amount, status, project and references. End date exclusive; paginate with nextAfterId and identical filters.", inputSchema: paymentsInput, annotations: read }, a => call("payments", a));
  server.registerTool("forestly_list_commitments", { description: "Read commitments, people, due dates, notes, native currency amounts, recorded paid and pending balances. Search matches person label. Preserve status: cancelled or planned rows are not automatically payable.", inputSchema: projectsInput, annotations: read }, a => call("commitments", a));
  server.registerTool("roblox_get_analytics", { description: "Query official daily Roblox analytics: engagement, D1/D7/D30 retention, revenue, payer conversion, acquisition or peak CCU. One approved experience and up to 90 days per call. Returns raw daily points and status; missing data is not zero.", inputSchema: analyticsInput, annotations: { ...read, openWorldHint: true } }, a => call("analytics", a));
  server.registerTool("roblox_list_group_roles", { description: "Read approved Roblox group roles using the configured API key. Use capability tool to find group IDs. Returns upstream nextPageToken when more pages exist.", inputSchema: groupInput, annotations: { ...read, openWorldHint: true } }, a => call("group_roles", a));
  server.registerTool("roblox_list_group_members", { description: "Read approved Roblox group memberships and role references. Use upstream nextPageToken as pageToken until empty.", inputSchema: groupInput, annotations: { ...read, openWorldHint: true } }, a => call("group_memberships", a));
  server.registerTool("forestly_update_project_state", { description: "Update an explicitly requested project's owner, target deadline, last update or priority. Requires mcp:write. Read project first and pass exact updatedAt. Provide a fresh UUID requestId and reason; reuse the same requestId and identical payload when retrying. Changes and before/after audit entries commit atomically. Does not certify QA, move money, or change payment amounts.", inputSchema: projectUpdateInput, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, a => call("project_update", a, true));
}

import { timingSafeEqual } from "node:crypto";
import { revalidateTag, unstable_cache } from "next/cache";
import { getOpsExpenses, listOpsPayments, listOpsProjects, listOpsCommitments, updateOpsProject, writeOpsPayment } from "@/server/forestly-ops";
import { getOpsAnalytics, getOpsGroup, getOpsGroupMember, pollOpsAnalytics } from "@/lib/roblox/ops-access";
import { changeOpsGroupRole, getOpsAction } from "@/server/roblox-role-actions";
import { adminCacheTags } from "@/lib/admin/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const cachedAnalytics = unstable_cache(getOpsAnalytics, ["forestly-mcp-daily-analytics"], { revalidate: 300 });
function matches(header: string | null, secret: string | undefined) {
  if (!header || !secret) return false;
  const a = Buffer.from(header), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } });
export async function POST(request: Request) {
  const header = request.headers.get("authorization");
  const canRead = matches(header, process.env.MCP_OPS_READ_SECRET);
  const canWrite = matches(header, process.env.MCP_OPS_WRITE_SECRET);
  if (!canRead && !canWrite) return json({ error: "Unauthorized" }, 401);
  let body: { operation?: string; input?: unknown };
  try { const text = await request.text(); if (text.length > 32768) return json({ error: "Request too large" }, 413); body = JSON.parse(text); }
  catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object") return json({ error: "Invalid request" }, 400);
  if (["project_update", "payment_write", "group_role_change"].includes(body.operation ?? "") && !canWrite) return json({ error: "Write authorization required" }, 403);
  try {
    let data: unknown;
    switch (body.operation) {
      case "projects": data = await listOpsProjects(body.input); break;
      case "expenses": data = await getOpsExpenses(body.input); break;
      case "payments": data = await listOpsPayments(body.input); break;
      case "commitments": data = await listOpsCommitments(body.input); break;
      case "analytics": data = await cachedAnalytics(body.input); break;
      case "analytics_operation": data = await pollOpsAnalytics(body.input); break;
      case "action_status": data = await getOpsAction(body.input); break;
      case "group_member": data = await getOpsGroupMember(body.input); break;
      case "group_role_change": data = await changeOpsGroupRole(body.input); break;
      case "group_roles": data = await getOpsGroup(body.input, "roles"); break;
      case "group_memberships": data = await getOpsGroup(body.input, "memberships"); break;
      case "project_update":
      case "payment_write":
        data = body.operation === "project_update" ? await updateOpsProject(body.input) : await writeOpsPayment(body.input);
        for (const tag of Object.values(adminCacheTags)) if (typeof tag === "string") revalidateTag(tag, { expire: 0 });
        revalidateTag(adminCacheTags.project((body.input as { projectId: string }).projectId), { expire: 0 });
        break;
      default: return json({ error: "Unknown operation" }, 400);
    }
    return json({ data });
  } catch (error) {
    // Drizzle errors can contain SQL parameters/private records. Never return or log them.
    if (error && typeof error === "object" && "issues" in error) return json({ error: "Invalid operation input" }, 400);
    if (error && typeof error === "object" && ("query" in error || ("code" in error && /^[0-9A-Z]{5}$/.test(String(error.code))))) return json({ error: "Database operation failed. For external role changes, inspect action status and membership before retrying." }, 503);
    return json({ error: error instanceof Error ? error.message : "Operation failed" }, 502);
  }
}

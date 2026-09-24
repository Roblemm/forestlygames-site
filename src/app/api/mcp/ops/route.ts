import {listDiscordPins,setDiscordMessagePin} from "@/server/discord/mcp-pins";
import {listDiscordRoles,getDiscordMemberRoles,changeDiscordMemberRole} from "@/server/discord/mcp-roles";
import {requestRobloxApi} from "@/server/roblox-api";
import {channelReadInput} from "@/lib/discord-workspace-contract";
import {liveChannel,getLiveDiscordMessage,listLiveDiscordMessages,listLiveChannels,listDiscordReactors} from "@/server/discord/mcp-live";
import {updateDiscordThread,reviewHiringApplicant} from "@/server/discord/mcp-thread-updates";
import {checkApplicationThread,listHiringApplicants,getHiringApplicant,addApplicantNote} from "@/server/discord/mcp-hiring";
import {addDiscordReaction} from "@/server/discord/mcp-reactions";
import { mutateOwnDiscordMessage, DiscordMessagePreflightError } from "@/server/discord/mcp-message-mutations";
import { createDiscordThread, listDiscordChildThreads } from "@/server/discord/mcp-threads";
import { getDiscordChannelAccess } from "@/server/discord/mcp-channel-access";
import { postOpsDiscordMessage } from "@/server/discord/mcp-messages";
import { writeOpsCommitment } from "@/server/commitment-ops";
import { listOpsRecords, writeOpsRecord, recordTables } from "@/server/ops-records";
import { timingSafeEqual } from "node:crypto";
import { revalidateTag, unstable_cache } from "next/cache";
import { getOpsExpenses, listOpsPayments, listOpsProjects, listOpsCommitments, updateOpsProject, writeOpsPayment, deleteOpsPayment } from "@/server/forestly-ops";
import { getOpsAnalytics, getOpsUniverseResource, getOpsGroup, getOpsGroupMember, pollOpsAnalytics } from "@/lib/roblox/ops-access";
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
  try {
    const text = await request.text();
    const bytes = Buffer.byteLength(text, "utf8");
    if (bytes > (canWrite ? 4_300_000 : 32768)) return json({ error: "Request too large" }, 413);
    body = JSON.parse(text);
    if (bytes > 32768 && !["discord_post_message","roblox_api_request"].includes(body?.operation??"")) return json({ error: "Request too large" }, 413);
  }
  catch { return json({ error: "Invalid JSON" }, 400); }
  if (!body || typeof body !== "object") return json({ error: "Invalid request" }, 400);
  if (["discord_set_message_pin","discord_change_member_role","roblox_api_request","discord_update_thread","forestly_review_applicant","forestly_add_applicant_note","discord_add_reaction", "discord_edit_message", "discord_delete_message", "discord_create_thread", "discord_post_message", "project_update", "payment_write", "payment_delete", "group_role_change", "commitment_create", "commitment_update", "commitment_delete", "resources_write", "funding_sources_write", "accounts_write", "projects_write"].includes(body.operation ?? "") && !canWrite) return json({ error: "Write authorization required" }, 403);
  try {
    let data: unknown;
    switch (body.operation) {
      case "discord_list_pins":data=await listDiscordPins(body.input);break;
      case "discord_set_message_pin":data=await setDiscordMessagePin(body.input);break;
      case "discord_list_roles":data=await listDiscordRoles(body.input);break;
      case "discord_get_member_roles":data=await getDiscordMemberRoles(body.input);break;
      case "discord_change_member_role":data=await changeDiscordMemberRole(body.input);break;
      case "roblox_api_request":data=await requestRobloxApi(body.input);break;
      case "discord_list_channels_live":data=await listLiveChannels(body.input);break;
      case "discord_get_channel":{const a=channelReadInput.parse(body.input);data=await liveChannel(a.channelId,a.guildId);break;}
      case "discord_list_messages_live":data=await listLiveDiscordMessages(body.input);break;
      case "discord_get_message":data=await getLiveDiscordMessage(body.input);break;
      case "discord_list_reaction_users":data=await listDiscordReactors(body.input);break;
      case "discord_update_thread":data=await updateDiscordThread(body.input);break;
      case "forestly_check_application_thread":data=await checkApplicationThread(body.input);break;
      case "forestly_list_applicants":data=await listHiringApplicants(body.input);break;
      case "forestly_get_applicant":data=await getHiringApplicant(body.input);break;
      case "forestly_review_applicant":data=await reviewHiringApplicant(body.input);break;
      case "forestly_add_applicant_note":data=await addApplicantNote(body.input);break;
      case "discord_add_reaction": data=await addDiscordReaction(body.input);break;
      case "discord_edit_message": data = await mutateOwnDiscordMessage(body.input,"edit"); break;
      case "discord_delete_message": data = await mutateOwnDiscordMessage(body.input,"delete"); break;
      case "discord_create_thread": data = await createDiscordThread(body.input); break;
      case "discord_list_child_threads": data = await listDiscordChildThreads(body.input); break;
      case "discord_channel_access": data = await getDiscordChannelAccess(body.input); break;
      case "discord_post_message": data = await postOpsDiscordMessage(body.input); break;
      case "universe": data=await getOpsUniverseResource(body.input);break;
      case "place": data=await getOpsUniverseResource(body.input,true);break;
      case "analytics_dimensions": data=await getOpsAnalytics(body.input,true); break;
      case "commitment_create": case "commitment_update": case "commitment_delete":
        data=await writeOpsCommitment(body.input,body.operation.slice(11) as "create"|"update"|"delete");
        for(const tag of Object.values(adminCacheTags)) if(typeof tag==='string') revalidateTag(tag,{expire:0});
        revalidateTag(adminCacheTags.project((body.input as {projectId:string}).projectId),{expire:0});break;
      case "projects_write": case "resources_write": case "funding_sources_write": case "accounts_write":
        data=await writeOpsRecord(body.input,body.operation.slice(0,-6) as "projects"|"resources"|"funding_sources"|"accounts");
        for(const tag of Object.values(adminCacheTags)) if(typeof tag==='string') revalidateTag(tag,{expire:0});
        if(body.operation==='projects_write')revalidateTag(adminCacheTags.project((body.input as {id:string}).id),{expire:0});break;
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
      case "payment_delete":
        data = body.operation === "project_update" ? await updateOpsProject(body.input) : body.operation === "payment_delete" ? await deleteOpsPayment(body.input) : await writeOpsPayment(body.input);
        for (const tag of Object.values(adminCacheTags)) if (typeof tag === "string") revalidateTag(tag, { expire: 0 });
        revalidateTag(adminCacheTags.project((body.input as { projectId: string }).projectId), { expire: 0 });
        break;
      default:
        if(body.operation && Object.hasOwn(recordTables,body.operation)) {data=await listOpsRecords(body.input,body.operation as keyof typeof recordTables);break;}
        return json({ error: "Unknown operation" }, 400);
    }
    return json({ data });
  } catch (error) {
    if (error instanceof DiscordMessagePreflightError) return json({error:error.message},error.status);
    // Drizzle errors can contain SQL parameters/private records. Never return or log them.
    if (error && typeof error === "object" && "issues" in error) return json({ error: "Invalid operation input" }, 400);
    if (error && typeof error === "object" && ("query" in error || ("code" in error && /^[0-9A-Z]{5}$/.test(String(error.code))))) return json({ error: "Database operation failed. For external role changes, inspect action status and membership before retrying." }, 503);
    return json({ error: error instanceof Error ? error.message : "Operation failed" }, 502);
  }
}

import {createHash} from "node:crypto";
import {sql} from "drizzle-orm";
import {getDb} from "../../db";
import {trubooBotToken} from "../../lib/truboo-servers";
import {discordRolesInput,discordMemberRolesInput,discordMemberRoleWriteInput} from "../../lib/discord-role-contract";
import {discordReadClient,type LiveDependencies} from "./mcp-live";
type Role={id:string;name:string;position:number;permissions:string;managed:boolean;color?:number;hoist?:boolean;mentionable?:boolean};
type Member={user:{id:string;username?:string;global_name?:string};roles:string[];nick?:string|null};
type Dependencies=LiveDependencies&{db:Pick<ReturnType<typeof getDb>,"execute">};
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function roleContext(guildId:string,deps?:LiveDependencies){
 const read=discordReadClient(deps);
 const [roles,bot]=await Promise.all([read<Role[]>(`/guilds/${guildId}/roles`),read<{id:string}>("/users/@me")]);
 const member=await read<Member>(`/guilds/${guildId}/members/${bot.id}`);
 if(member.user.id!==bot.id||!roles.some(r=>r.id===guildId))throw new Error("Discord role/server identity mismatch.");
 const held=roles.filter(r=>r.id===guildId||member.roles.includes(r.id));
 const bits=held.reduce((n,r)=>n|BigInt(r.permissions),BigInt(0)),canManage=Boolean(bits&(BigInt(8)|(BigInt(1)<<BigInt(28))));
 const highest=held.reduce((top,r)=>r.position>top.position||(r.position===top.position&&BigInt(r.id)<BigInt(top.id))?r:top,held[0]);
 const manageable=(r:Role)=>canManage&&!r.managed&&r.id!==guildId&&(r.position<highest.position||(r.position===highest.position&&BigInt(r.id)>BigInt(highest.id)));
 return {roles,botId:bot.id,canManage,highest,manageable,read};
}
export async function listDiscordRoles(input:unknown,deps?:LiveDependencies){const a=discordRolesInput.parse(input),c=await roleContext(a.guildId,deps);return {guildId:a.guildId,botId:c.botId,canManageRoles:c.canManage,highestBotRole:c.highest,roles:c.roles.map(r=>({...r,manageableByTruboo:c.manageable(r)})),coverage:"Live server roles. Managed/integration roles and @everyone cannot be assigned or removed. Discord enforces permissions and hierarchy at execution."};}
export async function getDiscordMemberRoles(input:unknown,deps?:LiveDependencies){const a=discordMemberRolesInput.parse(input),c=await roleContext(a.guildId,deps),member=await c.read<Member>(`/guilds/${a.guildId}/members/${a.userId}`);if(member.user.id!==a.userId)throw new Error("Member identity mismatch.");return {guildId:a.guildId,userId:a.userId,member,roles:c.roles.filter(r=>r.id===a.guildId||member.roles.includes(r.id)).map(r=>({...r,manageableByTruboo:c.manageable(r)}))};}
export async function changeDiscordMemberRole(input:unknown,deps?:Dependencies){
 const a=discordMemberRoleWriteInput.parse(input),db=deps?.db??getDb(),payload=JSON.stringify(a);
 if(!a.dryRun){const old=await db.execute<{matches:boolean;metadata:{state:string};after:unknown}>(sql`select event_type='mcp.discord.member_role' and metadata->'request'=${payload}::jsonb as matches,metadata,after from admin_activity_log where id=${a.requestId}::uuid`);if(old.rows.length){if(!old.rows[0].matches)throw new Error("Request ID already used for a different operation.");return {replayed:true,state:old.rows[0].metadata.state,result:old.rows[0].after};}}
 const c=await roleContext(a.guildId,deps),role=c.roles.find(r=>r.id===a.roleId);
 if(!role)throw new Error("Role does not exist in the selected server.");
 if(!c.manageable(role))throw new Error("Truboo needs Manage Roles and a higher role than the target. Managed roles and @everyone cannot be assigned/removed.");
 const member=await c.read<Member>(`/guilds/${a.guildId}/members/${a.userId}`);if(member.user.id!==a.userId)throw new Error("Member identity mismatch.");
 const version=hash({guild:a.guildId,user:a.userId,roles:[...member.roles].sort(),role,highest:c.highest,canManage:c.canManage});
 if(a.expectedVersion&&a.expectedVersion!==version)throw new Error("Member roles or server role configuration changed since preview; preview again.");
 const unchanged=member.roles.includes(a.roleId)===(a.action==="add");
 const preview={guildId:a.guildId,userId:a.userId,action:a.action,role,beforeRoles:member.roles,unchanged};
 if(a.dryRun)return {dryRun:true,expectedVersion:version,...preview,instruction:"No changes. Execute the requested role change with expectedVersion and dryRun=false. This grants/revokes role-based access; user intent is required. Other member roles are preserved."};
 const inserted=await db.execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,metadata) values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner','mcp.discord.member_role',${a.reason},'discord_member',${a.guildId+':'+a.userId},${JSON.stringify(preview)}::jsonb,jsonb_build_object('state','attempting','request',${payload}::jsonb)) on conflict(id) do nothing returning id`);if(!inserted.rows.length)throw new Error("Request is processing; inspect action status.");
 try{
  if(!unchanged){const response=await (deps?.fetcher??fetch)(`https://discord.com/api/v10/guilds/${a.guildId}/members/${a.userId}/roles/${a.roleId}`,{method:a.action==="add"?"PUT":"DELETE",headers:{authorization:`Bot ${deps?.token??trubooBotToken(process.env)}`,"x-audit-log-reason":encodeURIComponent(a.reason)},redirect:"manual",signal:AbortSignal.timeout(15000)});
   if(response.status!==204){const state=response.status>=400&&response.status<500?"rejected":"uncertain";const result={state,upstreamStatus:response.status,retryAfter:response.headers.get("retry-after")};await db.execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state',${state}::text) where id=${a.requestId}::uuid`);return {requestId:a.requestId,...result};}}
  const after=await c.read<Member>(`/guilds/${a.guildId}/members/${a.userId}`);
  if(after.user.id!==a.userId||after.roles.includes(a.roleId)!==(a.action==="add"))throw new Error("Role change could not be verified.");
  const result={...preview,afterRoles:after.roles};await db.execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
  return {requestId:a.requestId,state:"complete",result};
 }catch{await db.execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);throw new Error("Role change outcome uncertain. Inspect member roles and forestly_get_action_status; this request ID will not execute again.");}
}

import {createHash} from "node:crypto";
import {sql} from "drizzle-orm";
import {getDb} from "../../db";
import {trubooBotToken} from "../../lib/truboo-servers";
import {threadUpdateInput,applicantReviewInput,HIRING_GUILD,APPLICATION_PARENT} from "../../lib/discord-workspace-contract";
import {liveChannel,type LiveChannel,type LiveDependencies} from "./mcp-live";
import {indexHiringThreads} from "./hiring-index";
import {planApplicationThreadUpdate,planApplicationThreadUpdateFromCurrentName,inferDisplayNameFromThreadName} from "./application-bot";
type Dependencies=LiveDependencies&{db:Pick<ReturnType<typeof getDb>,"execute">};
type Base={threadId:string;guildId?:string;expectedVersion?:string;requestId:string;reason:string;dryRun:boolean};
type Patch={name?:string;archived?:boolean;locked?:boolean;applied_tags?:string[]};
export function threadVersion(c:LiveChannel){return createHash("sha256").update(JSON.stringify({id:c.id,guildId:c.guild_id,parentId:c.parent_id,name:c.name,type:c.type,metadata:c.thread_metadata,appliedTags:[...(c.applied_tags??[])].sort()})).digest("hex");}
async function changeThread(a:Base,eventType:string,raw:unknown,plan:(c:LiveChannel)=>Patch|Promise<Patch>,deps?:Dependencies){
 const db=deps?.db??getDb(),payload=JSON.stringify(raw);
 if(!a.dryRun){const old=await db.execute<{matches:boolean;metadata:{state:string};after:unknown}>(sql`select event_type=${eventType} and metadata->'request'=${payload}::jsonb as matches,metadata,after from admin_activity_log where id=${a.requestId}::uuid`);if(old.rows.length){if(!old.rows[0].matches)throw new Error("Request ID already used for a different operation.");return {replayed:true,state:old.rows[0].metadata.state,result:old.rows[0].after};}}
 const before=await liveChannel(a.threadId,a.guildId,deps);
 if(![10,11,12].includes(before.type)||!before.thread_metadata)throw new Error("Choose an existing thread or forum post, not a parent channel/category.");
 const version=threadVersion(before);if(a.expectedVersion&&a.expectedVersion!==version)throw new Error("Thread changed since preview; obtain a new preview before applying changes.");
 const patch=await plan(before);
 if(before.thread_metadata.archived&&(patch.name!==undefined||patch.locked!==undefined||patch.applied_tags!==undefined)&&patch.archived!==false)throw new Error("Thread is archived. Explicitly reopen it before renaming, changing tags or changing its lock; no change attempted.");
 if(a.dryRun)return {dryRun:true,expectedVersion:version,before:{id:before.id,guildId:before.guild_id,parentId:before.parent_id,name:before.name,appliedTagIds:before.applied_tags??[],...before.thread_metadata},proposed:patch,instruction:"No Discord changes. Execute the authorized update with this expectedVersion and dryRun=false. Archiving closes/hides a thread; it does not delete messages. Discord enforces permissions; this is not an atomic Discord version lock."};
 const inserted=await db.execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,metadata) values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner',${eventType},${a.reason},'discord_thread',${a.threadId},${JSON.stringify(before)}::jsonb,jsonb_build_object('request',${payload}::jsonb,'state','attempting')) on conflict(id) do nothing returning id`);
 if(!inserted.rows.length)throw new Error("Request already processing; inspect action status.");
 try{
  const response=await (deps?.fetcher??fetch)(`https://discord.com/api/v10/channels/${a.threadId}`,{method:"PATCH",headers:{authorization:`Bot ${deps?.token??trubooBotToken(process.env)}`,"content-type":"application/json"},redirect:"manual",signal:AbortSignal.timeout(15000),body:JSON.stringify(patch)});
  if(!response.ok){const state=response.status>=400&&response.status<500?"rejected":"uncertain",data=await response.json().catch(()=>null) as {retry_after?:number}|null;const result={state,upstreamStatus:response.status,retryAfterSeconds:response.status===429?data?.retry_after??null:null};await db.execute(sql`update admin_activity_log set metadata=metadata||${JSON.stringify(result)}::jsonb where id=${a.requestId}::uuid`);return {requestId:a.requestId,...result,instruction:"This ID will not execute again. Inspect action status for uncertain results; fix permissions/rate limits before submitting a new request."};}
  const c=await response.json() as LiveChannel;
  if(c.id!==before.id||c.guild_id!==before.guild_id||c.parent_id!==before.parent_id||c.type!==before.type||!c.thread_metadata)throw new Error("Unverifiable thread response.");
  if((patch.name!==undefined&&c.name!==patch.name)||(patch.archived!==undefined&&c.thread_metadata.archived!==patch.archived)||(patch.locked!==undefined&&c.thread_metadata.locked!==patch.locked))throw new Error("Thread change not confirmed.");
  if(patch.applied_tags!==undefined&&JSON.stringify([...(c.applied_tags??[])].sort())!==JSON.stringify([...patch.applied_tags].sort()))throw new Error("Tag update not confirmed.");
  // Keep cached channel metadata and the applicant index aligned; notes live separately.
  await db.execute(sql`update discord_channels set name=${c.name},is_archived=${c.thread_metadata.archived},updated_at=now() where id=${c.id} and guild_id=${c.guild_id}`);
  await indexHiringThreads(c.guild_id!,[c],db);
  const result={thread:c,expectedVersion:threadVersion(c),url:`https://discord.com/channels/${c.guild_id}/${c.id}`};
  await db.execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
  return {requestId:a.requestId,state:"complete",result};
 }catch{
  await db.execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);
  throw new Error("Thread update outcome uncertain; inspect live thread and forestly_get_action_status. This ID will not execute again.");
 }
}
export async function updateDiscordThread(input:unknown,deps?:Dependencies){
 const a=threadUpdateInput.parse(input);
 return changeThread(a,"mcp.discord.thread.update",a,async c=>{
  if(a.appliedTagIds!==undefined){
   if(!c.parent_id)throw new Error("Tag updates require a forum/media post parent.");
   const parent=await liveChannel(c.parent_id,c.guild_id,deps);
   if(![15,16].includes(parent.type)||c.type!==11)throw new Error("Tags can only be changed on forum/media posts.");
   const available=new Set((parent.available_tags??[]).map(t=>t.id));
   if(a.appliedTagIds.some(id=>!available.has(id)))throw new Error("Tag ID is not available in this post's parent forum. Read its available_tags again.");
  }
  return {...a.name!==undefined?{name:a.name}:{},...a.archived!==undefined?{archived:a.archived}:{},...a.locked!==undefined?{locked:a.locked}:{},...a.appliedTagIds!==undefined?{applied_tags:a.appliedTagIds}:{}};
 },deps);
}
export async function reviewHiringApplicant(input:unknown,deps?:Dependencies){
 const a=applicantReviewInput.parse(input);
 return changeThread({...a,guildId:HIRING_GUILD},"mcp.hiring.review",a,c=>{
  if(c.parent_id!==APPLICATION_PARENT)throw new Error("This is not an application thread under join-the-studio.");
  const displayName=a.action==="rename"?a.displayName!:inferDisplayNameFromThreadName(c.name);
  const plan=displayName?planApplicationThreadUpdate({action:a.action,currentThreadName:c.name,displayName,role:a.role,tier:a.tier,rating:a.rating}):planApplicationThreadUpdateFromCurrentName({action:a.action as "rate"|"tier"|"review"|"queue",currentThreadName:c.name,tier:a.tier,rating:a.rating});
  return {name:plan.newName};
 },deps);
}

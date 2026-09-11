import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { discordCreateThreadInput, discordListThreadsInput } from "../../lib/discord-mcp-contract";
type Channel = { id: string; guild_id?: string; parent_id?: string; type: number; name: string; flags?: number; available_tags?: {id:string;name:string;moderated?:boolean}[]; owner_id?: string; message_count?: number; member_count?: number; thread_metadata?: {archived:boolean;locked:boolean;archive_timestamp:string;auto_archive_duration:number;invitable?:boolean} };
type Dependencies = { fetcher: typeof fetch; token: string; db?: Pick<ReturnType<typeof getDb>, "execute"> };
function client(guildId: string | undefined, deps?: Dependencies) {
  const token=deps?.token ?? (guildId && guildId===process.env.APPLICATION_GUILD_ID?.trim() ? process.env.APPLICATION_BOT_TOKEN : process.env.DISCORD_BOT_TOKEN)?.trim();
  if(!token) throw new Error("Discord bot is not configured.");
  const fetcher=deps?.fetcher ?? fetch;
  const deadline=Date.now()+35000;
  return async(path:string,body?:unknown) => {
    if(Date.now()>=deadline)throw new Error("Discord operation time budget exhausted.");
    try { return await fetcher(`https://discord.com/api/v10${path}`,{method:body===undefined?"GET":"POST",headers:{authorization:`Bot ${token}`,"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),redirect:"manual",signal:AbortSignal.timeout(Math.max(1,Math.min(10000,deadline-Date.now())))}); }
    catch { throw new Error("Discord request failed; check action status before retrying a creation."); }
  };
}
async function parentChannel(read:ReturnType<typeof client>, id:string, guildId?:string) {
  const response=await read(`/channels/${id}`);
  if(!response.ok) throw new Error(`Parent channel lookup returned HTTP ${response.status}; no thread created.`);
  const parent=await response.json() as Channel;
  if(parent.id!==id || !parent.guild_id || (guildId && parent.guild_id!==guildId)) throw new Error("Parent channel/server identity mismatch.");
  if(![0,5,15,16].includes(parent.type)) throw new Error("Choose a text, announcement, forum or media parent, not a category or child thread.");
  return parent;
}
function summary(thread:Channel,guildId:string) {
 return {id:thread.id,parentChannelId:thread.parent_id,name:thread.name,type:thread.type,isPrivate:thread.type===12,ownerId:thread.owner_id,messageCount:thread.message_count,memberCount:thread.member_count,archived:thread.thread_metadata?.archived,locked:thread.thread_metadata?.locked,archiveTimestamp:thread.thread_metadata?.archive_timestamp,url:`https://discord.com/channels/${guildId}/${thread.id}`};
}
export async function listDiscordChildThreads(input:unknown,deps?:Dependencies) {
 const a=discordListThreadsInput.parse(input),read=client(a.guildId,deps),parent=await parentChannel(read,a.parentChannelId,a.guildId);
 const path=a.mode==="active"?`/guilds/${parent.guild_id}/threads/active`:a.mode==="archived_joined_private"?`/channels/${parent.id}/users/@me/threads/archived/private`:`/channels/${parent.id}/threads/archived/${a.mode==="archived_private"?"private":"public"}`;
 const params=new URLSearchParams({limit:String(a.limit)});if(a.cursor&&a.mode!=="active")params.set("before",a.cursor);
 const response=await read(path+(a.mode==="active"?"":`?${params}`));
 if(!response.ok) throw new Error(`Discord thread listing returned HTTP ${response.status}. Missing permissions are not an empty list; private archives may require Manage Threads. Try archived_joined_private for the bot's joined threads.`);
 const data=await response.json() as {threads:Channel[];has_more?:boolean};
 if(!Array.isArray(data.threads))throw new Error("Discord returned an invalid thread listing.");
 let threads=data.threads.filter(t=>t.parent_id===parent.id);
 let hasMore=Boolean(data.has_more),nextCursor:string|null=null;
 if(a.mode==="active") {
   threads=threads.filter(t=>!a.cursor||BigInt(t.id)>BigInt(a.cursor)).sort((x,y)=>BigInt(x.id)<BigInt(y.id)?-1:1);
   hasMore=threads.length>a.limit;threads=threads.slice(0,a.limit);if(hasMore)nextCursor=threads.at(-1)!.id;
 } else if(hasMore) {
   const last=data.threads.at(-1);nextCursor=a.mode==="archived_joined_private"?last?.id??null:last?.thread_metadata?.archive_timestamp??null;
   if(!nextCursor||nextCursor===a.cursor)throw new Error("Discord archive cursor did not advance; listing is incomplete.");
 }
 return {parent:{id:parent.id,guildId:parent.guild_id,name:parent.name,type:parent.type,availableTags:parent.available_tags??[],requiresTag:Boolean((parent.flags??0)&16)},mode:a.mode,threads:threads.map(t=>summary(t,parent.guild_id!)),hasMore,nextCursor,checkedAt:new Date().toISOString(),coverage:"Live threads visible to the selected bot in this mode. Active and archived modes are separate; private/joined-private coverage differs. Active pages refresh live data and can change between calls. No thread membership or messages are changed."};
}
export async function createDiscordThread(input:unknown,deps?:Dependencies) {
 const a=discordCreateThreadInput.parse(input),read=client(a.guildId,deps),db=deps?.db??getDb(),payload=JSON.stringify(a);
 if(!a.dryRun) {
   const prior=await db.execute<{matches:boolean;metadata:{state:string};after:unknown}>(sql`select event_type='mcp.discord.thread' and metadata->'request'=${payload}::jsonb as matches,metadata,after from admin_activity_log where id=${a.requestId}::uuid`);
   if(prior.rows.length) { const row=prior.rows[0];if(!row.matches)throw new Error("Request ID already used for a different operation.");return {requestId:a.requestId,replayed:true,state:row.metadata.state,thread:row.after,instruction:"This ID will not create again. Inspect action status and child threads for uncertain/attempting results."}; }
 }
 const parent=await parentChannel(read,a.parentChannelId,a.guildId);
 if(parent.type===16)throw new Error("Media post creation requires a starter file and is not supported by this tool. Use a text or forum parent; media child threads can still be listed.");
 const forum=parent.type===15;
 if(forum&&(a.visibility!=="public"||a.sourceMessageId||!a.starterContent))throw new Error("Forum posts require public visibility and starterContent, without sourceMessageId.");
 if(!forum&&(a.starterContent||a.appliedTagIds.length))throw new Error("starterContent and appliedTagIds apply only to forum posts. Send a separate message after creating a text thread.");
 if(parent.type===5&&(!a.sourceMessageId||a.visibility!=="public"))throw new Error("Announcement threads require sourceMessageId and public visibility.");
 if(a.visibility!=="private"&&a.invitable)throw new Error("invitable applies only to private threads.");
 if(forum) {
   if(a.appliedTagIds.some(id=>!parent.available_tags?.some(t=>t.id===id)))throw new Error("A selected tag does not belong to the forum. List child threads to read availableTags.");
   if(((parent.flags??0)&16)&&!a.appliedTagIds.length)throw new Error("This forum requires a tag. List child threads to read availableTags.");
 }
 if(a.sourceMessageId) {
   const r=await read(`/channels/${parent.id}/messages/${a.sourceMessageId}`);
   if(!r.ok)throw new Error(`Source message lookup returned HTTP ${r.status}; no thread created.`);
   const message=await r.json() as {id:string;channel_id:string;thread?:unknown};
   if(message.id!==a.sourceMessageId||message.channel_id!==parent.id||message.thread)throw new Error("Source message mismatched or already has a thread.");
 }
 const body={name:a.name,auto_archive_duration:a.autoArchiveDuration,...(forum?{message:{content:a.starterContent,allowed_mentions:{parse:[],replied_user:false}},applied_tags:a.appliedTagIds}:a.sourceMessageId?{}:{type:a.visibility==="private"?12:11,...(a.visibility==="private"?{invitable:a.invitable}:{})})};
 const preview={guildId:parent.guild_id,parentChannelId:parent.id,parentName:parent.name,name:a.name,visibility:a.visibility,sourceMessageId:a.sourceMessageId,starterContent:a.starterContent,appliedTagIds:a.appliedTagIds,autoArchiveDuration:a.autoArchiveDuration,invitable:a.visibility==="private"?a.invitable:null};
 if(a.dryRun)return {dryRun:true,...preview,instruction:"No thread created or users invited. Discord enforces create/send/tag permissions when executed. Public thread visibility follows the parent; private threads are initially for the creating bot and moderators with access."};
 const inserted=await db.execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,metadata) values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner','mcp.discord.thread',${a.reason},'discord_channel',${parent.id},jsonb_build_object('request',${payload}::jsonb,'state','attempting')) on conflict(id) do nothing returning id`);
 if(!inserted.rows.length)throw new Error("Request already processing; inspect forestly_get_action_status.");
 try {
   const response=await read(a.sourceMessageId?`/channels/${parent.id}/messages/${a.sourceMessageId}/threads`:`/channels/${parent.id}/threads`,body);
   if(!response.ok) {
     const state=response.status>=400&&response.status<500?"rejected":"uncertain";
     const data=await response.json().catch(()=>null) as {retry_after?:number}|null;
     const retryAfterSeconds=response.status===429&&typeof data?.retry_after==="number"?data.retry_after:null;
     await db.execute(sql`update admin_activity_log set metadata=metadata||${JSON.stringify({state,upstreamStatus:response.status,retryAfterSeconds})}::jsonb where id=${a.requestId}::uuid`);
     return {requestId:a.requestId,state,upstreamStatus:response.status,retryAfterSeconds,instruction:"This ID will not create again. For uncertain results inspect child threads/action status before considering another request; for rejection resolve permissions or wait for the rate limit."};
   }
   const thread=await response.json() as Channel;
   if(!/^\d{17,20}$/.test(thread.id)||thread.parent_id!==parent.id||thread.guild_id!==parent.guild_id||thread.type!==(a.visibility==="private"?12:parent.type===5?10:11))throw new Error("Unverifiable created thread.");
   const result=summary(thread,parent.guild_id!);
   await db.execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
   return {requestId:a.requestId,state:"complete",thread:result};
 }catch {
   await db.execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);
   throw new Error("Thread creation outcome uncertain. Inspect child threads and forestly_get_action_status; this request ID will not create again.");
 }
}

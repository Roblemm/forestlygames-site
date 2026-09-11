import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { discordEditMessageInput,discordDeleteMessageInput } from "../../lib/discord-mcp-contract";
import { resolveDiscordAllowedMentions } from "./mcp-mentions";
export class DiscordMessagePreflightError extends Error {
 constructor(message:string,public readonly status:number){super(message);this.name="DiscordMessagePreflightError";}
}

type Message={id:string;channel_id:string;author:{id:string};webhook_id?:string;type:number;content:string;timestamp:string;edited_timestamp:string|null;attachments:{id:string;filename:string;size:number}[];embeds?:unknown[];components?:unknown[];flags?:number};
type Dependencies={db:Pick<ReturnType<typeof getDb>,"execute">;fetcher:typeof fetch;token:string};
export function discordMessageVersion(m:Message){return createHash("sha256").update(JSON.stringify({id:m.id,channelId:m.channel_id,authorId:m.author.id,content:m.content,editedAt:m.edited_timestamp,attachments:m.attachments.map(f=>({id:f.id,filename:f.filename,size:f.size})),embeds:m.embeds??[],components:m.components??[],flags:m.flags??0})).digest("hex");}
export async function mutateOwnDiscordMessage(input:unknown,kind:"edit"|"delete",deps?:Dependencies){
 const a=(kind==="edit"?discordEditMessageInput:discordDeleteMessageInput).parse(input);
 const db=deps?.db??getDb(),fetcher=deps?.fetcher??fetch;
 const token=deps?.token??(a.guildId&&a.guildId===process.env.APPLICATION_GUILD_ID?.trim()?process.env.APPLICATION_BOT_TOKEN:process.env.DISCORD_BOT_TOKEN)?.trim();
 if(!token)throw new Error("Discord bot is not configured.");
 const eventType=`mcp.discord.message.${kind}`,payload=JSON.stringify(a),started=Date.now();
 if(!a.dryRun){
  const prior=await db.execute<{matches:boolean;metadata:{state:string};after:unknown}>(sql`select event_type=${eventType} and metadata->'request'=${payload}::jsonb as matches,metadata,after from admin_activity_log where id=${a.requestId}::uuid`);
  if(prior.rows.length){const row=prior.rows[0];if(!row.matches)throw new Error("Request ID already used for a different operation.");return {requestId:a.requestId,replayed:true,state:row.metadata.state,result:row.after,instruction:"This ID will not execute again. Inspect action status/live message for uncertain outcomes."};}
 }
 const endpoint=`/channels/${a.channelId}/messages/${a.messageId}`;
 const headers={authorization:`Bot ${token}`,"content-type":"application/json"};
 async function read<T>(path:string,stage:string):Promise<T>{
  let r:Response;try{r=await fetcher(`https://discord.com/api/v10${path}`,{headers,redirect:"manual",signal:AbortSignal.timeout(8000)});}catch{throw new DiscordMessagePreflightError(`Discord ${stage} lookup timed out or failed; no mutation attempted.`,503);}
  if(!r.ok)throw new DiscordMessagePreflightError(`Discord ${stage} lookup returned HTTP ${r.status}; no mutation attempted.${r.status===404 ? " Check the channel/message IDs and whether the message still exists." : r.status===403 ? " The selected bot cannot access this resource." : r.status===429 ? " Discord rate limited the lookup; wait before retrying." : ""}`,r.status===404?404:r.status===403||r.status===401?403:r.status===429?429:503);
  return await r.json() as T;
 }
 const [bot,channel,message]=await Promise.all([read<{id:string}>("/users/@me","bot identity"),read<{id:string;guild_id:string;type:number}>(`/channels/${a.channelId}`,"channel"),read<Message>(endpoint,"message")]);
 if(channel.id!==a.channelId||!channel.guild_id||(a.guildId&&a.guildId!==channel.guild_id)||message.id!==a.messageId||message.channel_id!==a.channelId)throw new DiscordMessagePreflightError("Discord server/channel/message identity mismatch; no mutation attempted.",400);
 if(!/^\d{17,20}$/.test(bot.id)||message.author?.id!==bot.id||message.webhook_id)throw new DiscordMessagePreflightError("Only messages authored directly by the selected bot can be edited or deleted. Check guildId selects the bot that posted this message. Other users, other bots and webhook messages are excluded.",403);
 if(![0,19].includes(message.type))throw new DiscordMessagePreflightError("System messages cannot be edited or deleted through this tool.",400);
 if(kind==="delete"&&[10,11,12].includes(channel.type)&&message.id===channel.id)throw new DiscordMessagePreflightError("Thread starter deletion is excluded; this tool must not delete a thread.",400);
 const version=discordMessageVersion(message);
 if(a.expectedVersion&&a.expectedVersion!==version)throw new DiscordMessagePreflightError("Message changed since preview. Read a new dryRun preview before proceeding.",409);
 const before={id:message.id,channelId:message.channel_id,authorId:bot.id,content:message.content,attachments:message.attachments,editedAt:message.edited_timestamp};
 let body:Record<string,unknown>|undefined;
 if(kind==="edit"){
  const edit=discordEditMessageInput.parse(input),content=edit.content??message.content;
  const retained=edit.retainAttachmentIds===undefined?message.attachments:message.attachments.filter(f=>edit.retainAttachmentIds!.includes(f.id));
  if(edit.retainAttachmentIds?.some(id=>!message.attachments.some(f=>f.id===id)))throw new Error("Cannot retain an attachment that is not on this message.");
  if(!content.trim()&&!retained.length&&!message.embeds?.length&&!message.components?.length)throw new Error("Edit would leave an empty message. Use delete instead.");
  const allowed=await resolveDiscordAllowedMentions(content,edit.allowedUserMentions??[],channel,{fetcher,token,deadline:started+23000});
  body={...(edit.content!==undefined?{content:edit.content}:{}),allowed_mentions:allowed,...(edit.retainAttachmentIds!==undefined?{attachments:retained.map(f=>({id:f.id}))}:{})};
 }
 if(a.dryRun)return {dryRun:true,operation:kind,expectedVersion:version,before,proposed:body??{deleteOnDiscord:true},instruction:"No changes made. Reuse this expectedVersion with dryRun=false for the authorized action. The selected bot's authorship was verified live. This snapshot is not an atomic Discord lock."};
 if(Date.now()-started>25000)throw new Error("Preflight budget exhausted; no mutation attempted.");
 const inserted=await db.execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,metadata) values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner',${eventType},${a.reason},'discord_message',${a.messageId},${JSON.stringify(before)}::jsonb,jsonb_build_object('request',${payload}::jsonb,'state','attempting','channelId',${a.channelId}::text,'guildId',${channel.guild_id}::text)) on conflict(id) do nothing returning id`);
 if(!inserted.rows.length)throw new Error("Request already processing; inspect forestly_get_action_status.");
 try{
  const r=await fetcher(`https://discord.com/api/v10${endpoint}`,{method:kind==="edit"?"PATCH":"DELETE",headers,redirect:"manual",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){
   const state=r.status>=400&&r.status<500?"rejected":"uncertain",data=await r.json().catch(()=>null) as {retry_after?:number}|null;
   const retryAfterSeconds=r.status===429&&typeof data?.retry_after==="number"?data.retry_after:null;
   await db.execute(sql`update admin_activity_log set metadata=metadata||${JSON.stringify({state,upstreamStatus:r.status,retryAfterSeconds})}::jsonb where id=${a.requestId}::uuid`);
   return {requestId:a.requestId,state,upstreamStatus:r.status,retryAfterSeconds,instruction:"This ID will not execute again. Check action status/live message before retrying uncertain results. For rejection, resolve permissions or wait for the rate limit before a new request."};
  }
  let result:Record<string,unknown>;
  if(kind==="delete"){
   if(r.status!==204)throw new Error("Unverifiable delete response.");
   result={id:a.messageId,channelId:a.channelId,deletedOnDiscord:true,archiveRetained:true};
  }else{
   const edited=await r.json() as Message;
   if(edited.id!==a.messageId||edited.channel_id!==a.channelId||edited.author?.id!==bot.id)throw new Error("Unverifiable edit response.");
   result={id:edited.id,channelId:edited.channel_id,content:edited.content,attachments:edited.attachments,expectedVersion:discordMessageVersion(edited),url:`https://discord.com/channels/${channel.guild_id}/${a.channelId}/${a.messageId}`,notificationDelivery:"Editing a message does not guarantee a fresh notification."};
  }
  await db.execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
  return {requestId:a.requestId,state:"complete",result};
 }catch{
  await db.execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);
  throw new Error("Discord mutation outcome uncertain. Inspect forestly_get_action_status and the live message; this request ID will not execute again.");
 }
}

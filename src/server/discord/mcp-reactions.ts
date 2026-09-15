import {sql} from "drizzle-orm";
import {getDb} from "../../db";
import {discordAddReactionInput,normalizeDiscordReactionEmoji} from "../../lib/discord-mcp-contract";
import {DiscordMessagePreflightError} from "./mcp-message-mutations";
type Dependencies={db:Pick<ReturnType<typeof getDb>,"execute">;fetcher:typeof fetch;token:string};
export async function addDiscordReaction(input:unknown,deps?:Dependencies){
 const a=discordAddReactionInput.parse(input),emoji=normalizeDiscordReactionEmoji(a.emoji),payload=JSON.stringify(a),started=Date.now();
 const fetcher=deps?.fetcher??fetch,token=deps?.token??(a.guildId&&a.guildId===process.env.APPLICATION_GUILD_ID?.trim()?process.env.APPLICATION_BOT_TOKEN:process.env.DISCORD_BOT_TOKEN)?.trim();
 if(!token)throw new Error("Discord bot is not configured.");
 const db=()=>deps?.db??getDb();
 if(!a.dryRun){
  const prior=await db().execute<{matches:boolean;metadata:{state:string};after:unknown}>(sql`select event_type='mcp.discord.reaction.add' and metadata->'request'=${payload}::jsonb as matches,metadata,after from admin_activity_log where id=${a.requestId}::uuid`);
  if(prior.rows.length){const row=prior.rows[0];if(!row.matches)throw new Error("Request ID already used for a different operation.");return {requestId:a.requestId,replayed:true,state:row.metadata.state,result:row.after};}
 }
 const channelPath=`https://discord.com/api/v10/channels/${a.channelId}`,messagePath=`${channelPath}/messages/${a.messageId}`,headers={authorization:`Bot ${token}`};
 async function read(path:string,stage:string){
  let r:Response;try{r=await fetcher(path,{headers,redirect:"manual",signal:AbortSignal.timeout(8000)});}catch{throw new DiscordMessagePreflightError(`Discord ${stage} lookup failed; no reaction attempted.`,503);}
  if(!r.ok)throw new DiscordMessagePreflightError(`Discord ${stage} lookup returned HTTP ${r.status}; no reaction attempted. Check IDs and bot access.`,[403,404,429].includes(r.status)?r.status:503);
  return r.json();
 }
 const [channel,message]=await Promise.all([read(channelPath,"channel"),read(messagePath,"message")]);
 if(channel.id!==a.channelId||!channel.guild_id||(a.guildId&&channel.guild_id!==a.guildId)||message.id!==a.messageId||message.channel_id!==a.channelId)throw new DiscordMessagePreflightError("Discord server/channel/message identity mismatch; no reaction attempted.",400);
 const result={channelId:a.channelId,messageId:a.messageId,guildId:channel.guild_id,emoji,url:`https://discord.com/channels/${channel.guild_id}/${a.channelId}/${a.messageId}`};
 if(a.dryRun)return {dryRun:true,...result,instruction:"No reaction added. Target exists and is accessible; Discord enforces Read Message History, Add Reactions and custom emoji permissions at execution. Set dryRun=false only for the requested reaction."};
 if(Date.now()-started>25000)throw new Error("Preflight time budget exhausted; no reaction attempted.");
 const inserted=await db().execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,metadata) values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner','mcp.discord.reaction.add',${a.reason},'discord_message',${a.messageId},jsonb_build_object('request',${payload}::jsonb,'state','attempting','channelId',${a.channelId}::text,'guildId',${channel.guild_id}::text)) on conflict(id) do nothing returning id`);
 if(!inserted.rows.length)throw new Error("Request already processing; inspect forestly_get_action_status.");
 try{
  const r=await fetcher(`${messagePath}/reactions/${encodeURIComponent(emoji)}/@me`,{method:"PUT",headers,redirect:"manual",signal:AbortSignal.timeout(15000)});
  if(!r.ok){
   const state=r.status>=400&&r.status<500?"rejected":"uncertain",data=await r.json().catch(()=>null) as {retry_after?:number;code?:number}|null;
   const retryAfterSeconds=r.status===429&&typeof data?.retry_after==="number"?data.retry_after:null;
   const outcome={state,upstreamStatus:r.status,discordCode:typeof data?.code==="number"?data.code:null,retryAfterSeconds};
   await db().execute(sql`update admin_activity_log set metadata=metadata||${JSON.stringify(outcome)}::jsonb where id=${a.requestId}::uuid`);
   return {requestId:a.requestId,...outcome,instruction:"Check action status before retrying uncertain outcomes. For rejection, fix permissions/emoji or wait for the rate limit before a new request ID. This ID will not execute again."};
  }
  if(r.status!==204)throw new Error("Unverifiable reaction response.");
  await db().execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
  return {requestId:a.requestId,state:"complete",result};
 }catch{
  await db().execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);
  throw new Error("Discord reaction outcome uncertain. Inspect forestly_get_action_status and the message; this request ID will not execute again.");
 }
}

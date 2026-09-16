import {trubooBotToken} from "../../lib/truboo-servers";
import {messageReadInput,messagesReadInput,liveChannelsInput,reactorsInput} from "../../lib/discord-workspace-contract";
import {normalizeDiscordReactionEmoji} from "../../lib/discord-mcp-contract";
import {DiscordMessagePreflightError} from "./mcp-message-mutations";
export type LiveDependencies={fetcher:typeof fetch;token:string};
export type LiveChannel={id:string;guild_id?:string;parent_id?:string;type:number;name:string;available_tags?:{id:string;name:string;moderated?:boolean}[];applied_tags?:string[];thread_metadata?:{archived:boolean;locked:boolean;archive_timestamp?:string}};
export function discordReadClient(deps?:LiveDependencies){
 const token=deps?.token??trubooBotToken(process.env),fetcher=deps?.fetcher??fetch;
 return async<T>(path:string):Promise<T>=>{
  let r:Response;try{r=await fetcher(`https://discord.com/api/v10${path}`,{headers:{authorization:`Bot ${token}`},redirect:"manual",signal:AbortSignal.timeout(8000)});}catch{throw new DiscordMessagePreflightError("Discord live read failed or timed out.",503);}
  if(!r.ok)throw new DiscordMessagePreflightError(`Discord live read returned HTTP ${r.status}. Check bot access and IDs; this is not an empty result.`,[403,404,429].includes(r.status)?r.status:503);
  return r.json() as Promise<T>;
 };
}
export async function liveChannel(id:string,guildId?:string,deps?:LiveDependencies){
 const c=await discordReadClient(deps)<LiveChannel>(`/channels/${id}`);
 if(c.id!==id||!c.guild_id||(guildId&&c.guild_id!==guildId))throw new DiscordMessagePreflightError("Discord channel/server identity mismatch.",400);
 return c;
}
export async function getLiveDiscordMessage(input:unknown,deps?:LiveDependencies){
 const a=messageReadInput.parse(input),c=await liveChannel(a.channelId,a.guildId,deps);
 const m=await discordReadClient(deps)<{id:string;channel_id:string;content?:string;author?:unknown;attachments?:unknown[];embeds?:unknown[];timestamp?:string;edited_timestamp?:string;message_reference?:unknown;reactions?:{emoji:{id:string|null;name:string|null;animated?:boolean};count:number;count_details?:{normal:number;burst:number};me:boolean;me_burst?:boolean}[]}>(`/channels/${a.channelId}/messages/${a.messageId}`);
 if(m.id!==a.messageId||m.channel_id!==a.channelId)throw new DiscordMessagePreflightError("Discord message identity mismatch.",400);
 return {guildId:c.guild_id,channelId:c.id,message:m,reactions:(m.reactions??[]).map(r=>({emoji:r.emoji,reactionKey:r.emoji.id&&r.emoji.name?`${r.emoji.name}:${r.emoji.id}`:r.emoji.name,count:r.count,normalCount:r.count_details?.normal??null,burstCount:r.count_details?.burst??null,reactedByTruboo:r.me,burstByTruboo:r.me_burst??false})),url:`https://discord.com/channels/${c.guild_id}/${c.id}/${m.id}`,checkedAt:new Date().toISOString(),coverage:"Live Discord snapshot; reaction counts change. Empty content may reflect Discord Message Content access, not an empty original message."};
}
export async function listLiveChannels(input:unknown,deps?:LiveDependencies){
 const a=liveChannelsInput.parse(input),read=discordReadClient(deps);
 const [channels,active]=await Promise.all([read<LiveChannel[]>(`/guilds/${a.guildId}/channels`),read<{threads:LiveChannel[]}>(`/guilds/${a.guildId}/threads/active`)]);
 const rows=[...channels,...active.threads].filter(c=>(!c.guild_id||c.guild_id===a.guildId)&&(!a.parentId||c.parent_id===a.parentId)&&(!a.query||c.name.toLowerCase().includes(a.query.toLowerCase()))&&(!a.after||BigInt(c.id)>BigInt(a.after))).sort((x,y)=>BigInt(x.id)<BigInt(y.id)?-1:1);
 const page=rows.slice(0,a.limit);return {guildId:a.guildId,channels:page.map(c=>({...c,url:`https://discord.com/channels/${a.guildId}/${c.id}`})),nextAfter:rows.length>a.limit?page.at(-1)!.id:null,coverage:"Server channel metadata and visible active threads. Metadata listing does not prove message access. Use discord_list_child_threads for archived/public/private thread pages."};
}
export async function listDiscordReactors(input:unknown,deps?:LiveDependencies){
 const a=reactorsInput.parse(input);await liveChannel(a.channelId,a.guildId,deps);
 const q=new URLSearchParams({limit:String(a.limit),type:a.reactionType==="burst"?"1":"0"});if(a.after)q.set("after",a.after);
 const users=await discordReadClient(deps)<{id:string;username?:string;global_name?:string;bot?:boolean}[]>(`/channels/${a.channelId}/messages/${a.messageId}/reactions/${encodeURIComponent(normalizeDiscordReactionEmoji(a.emoji))}?${q}`);
 return {channelId:a.channelId,messageId:a.messageId,emoji:a.emoji,reactionType:a.reactionType,users:users.map(u=>({id:u.id,username:u.username,displayName:u.global_name,bot:u.bot??false})),nextAfter:users.length===a.limit?users.at(-1)!.id:null,coverage:"Live paginated reaction users; counts/membership can change during pagination. A full page may require one final empty request."};
}

export async function listLiveDiscordMessages(input:unknown,deps?:LiveDependencies){
 const a=messagesReadInput.parse(input),c=await liveChannel(a.channelId,a.guildId,deps);
 if(![0,2,5,10,11,12,13].includes(c.type))throw new Error("Choose a message channel or existing thread; forum parents have child posts, not message timelines.");
 const q=new URLSearchParams({limit:String(a.limit)});if(a.before)q.set("before",a.before);
 const messages=await discordReadClient(deps)<{id:string;channel_id:string;content?:string;author?:unknown;timestamp?:string;edited_timestamp?:string;attachments?:unknown[];embeds?:unknown[];reactions?:unknown[];message_reference?:unknown}[]>(`/channels/${a.channelId}/messages?${q}`);
 if(messages.some(m=>m.channel_id!==a.channelId))throw new Error("Message channel identity mismatch.");
 return {guildId:c.guild_id,channelId:c.id,messages:messages.map(m=>({id:m.id,content:m.content,author:m.author,timestamp:m.timestamp,editedAt:m.edited_timestamp,attachments:m.attachments??[],embeds:m.embeds??[],reactions:m.reactions??[],replyReference:m.message_reference,url:`https://discord.com/channels/${c.guild_id}/${c.id}/${m.id}`})),nextBefore:messages.length===a.limit?messages.at(-1)!.id:null,coverage:"Live newest-first messages. Continue before=nextBefore with identical channel/guild. Full pages may need one final empty request. This read does not backfill the database. Empty content may reflect Message Content access."};
}

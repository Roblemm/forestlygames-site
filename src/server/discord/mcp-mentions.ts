import { getDiscordChannelAccess } from "./mcp-channel-access";
export async function resolveDiscordAllowedMentions(content:string, allowedUserMentions:string[], channel:{id:string;guild_id:string;type:number}, dependencies:{fetcher:typeof fetch;token:string;deadline:number}) {
  const mentioned=[...new Set([...content.matchAll(/<@!?(\d{17,20})>/g)].map(m=>m[1]))];
  if(allowedUserMentions.some(id=>!mentioned.includes(id)))throw new Error("Every allowed user mention must appear as <@USER_ID> in the resulting content.");
  const isThread=[10,11,12].includes(channel.type);
  if(isThread&&/<@&\d+>/.test(content))throw new Error("Role mentions in threads are blocked to avoid adding members. Use a plain role name.");
  const usersToCheck=isThread?mentioned:allowedUserMentions;
  if(usersToCheck.length){
    const access=await getDiscordChannelAccess({channelId:channel.id,guildId:channel.guild_id,userIds:usersToCheck},dependencies);
    if(access.users.length!==usersToCheck.length||access.users.some(user=>user.safeToMentionWithoutAdding!==true))throw new Error(isThread
      ?"Thread mention blocked: every mentioned user must have confirmed access and existing thread membership. Use discord_check_channel_access or plain display names; no message sent."
      :"User ping blocked: every ping recipient must have confirmed channel access. Use discord_check_channel_access; no message sent.");
  }
  return {parse:[],replied_user:false,...(allowedUserMentions.length?{users:allowedUserMentions}:{})};
}

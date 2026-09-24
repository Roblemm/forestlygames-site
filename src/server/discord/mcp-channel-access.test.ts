import { postOpsDiscordMessage } from "./mcp-messages";
import assert from "node:assert/strict";
import { test } from "node:test";
import { channelPermissions, getDiscordChannelAccess } from "./mcp-channel-access";
const guild="100000000000000001", channel="100000000000000002", parent="100000000000000003", user="100000000000000004", mod="100000000000000005", role="100000000000000006";
const view=BigInt(1)<<BigInt(10),history=BigInt(1)<<BigInt(16),manage=BigInt(1)<<BigInt(34);
test("permission overwrites use everyone, aggregate roles, then member precedence; owner/admin bypass",()=>{
 const member={user:{id:user},roles:[role]};
 const roles=[{id:guild,permissions:String(view|history)},{id:role,permissions:"0"}];
 const base={id:channel,type:0,permission_overwrites:[{id:guild,type:0,deny:String(view),allow:"0"},{id:role,type:0,allow:String(view),deny:"0"}]};
 assert.ok(channelPermissions(guild,mod,member,roles,base).bits&view);
 base.permission_overwrites.push({id:user,type:1,allow:"0",deny:String(view)});
 assert.equal(channelPermissions(guild,mod,member,roles,base).bits&view,BigInt(0));
 assert.ok(channelPermissions(guild,user,member,roles,base).bits&view);
 roles[1].permissions="8";assert.ok(channelPermissions(guild,mod,member,roles,base).elevated);
});
function fixture(type=12, joined=[user], failMembers=false, denyView=false) {
 const calls:string[]=[];
 const fetcher:typeof fetch=async(raw,init)=>{
  assert.ok(!init?.method || init.method==="GET");assert.ok(["error","manual"].includes(init?.redirect ?? ""));
  const path=new URL(String(raw)).pathname.replace("/api/v10","");calls.push(path);
  if(path===`/channels/${channel}`)return Response.json({id:channel,guild_id:guild,type,parent_id:parent,permission_overwrites:[]});
  if(path===`/channels/${parent}`)return Response.json({id:parent,guild_id:guild,type:0,permission_overwrites:denyView?[{id:guild,type:0,deny:String(view),allow:"0"}]:[]});
  if(path===`/guilds/${guild}`)return Response.json({id:guild,owner_id:"100000000000000099"});
  if(path===`/guilds/${guild}/roles`)return Response.json([{id:guild,permissions:String(view|history)},{id:role,permissions:String(manage)}]);
  if(path===`/channels/${channel}/thread-members`)return failMembers?Response.json({code:50013},{status:403}):Response.json(joined.map(user_id=>({user_id})));
  if(path.includes('/thread-members/'))return Response.json({code:50013},{status:403});
  const member=(id:string)=>({user:{id,username:id},roles:id===mod?[role]:[]});
  if(path===`/guilds/${guild}/members`)return Response.json([member(user),member(mod)]);
  if(path.startsWith(`/guilds/${guild}/members/`))return Response.json(member(path.split('/').at(-1)!));
  throw new Error("unexpected endpoint");
 };
 return {fetcher,token:"test",calls};
}
test("private thread members, nonmembers, moderator visibility and unknown membership stay distinct",async()=>{
 const absent="100000000000000007";
 const r=await getDiscordChannelAccess({channelId:channel,userIds:[user,mod,absent]},fixture());
 const byId=(id:string)=>r.users.find(u=>u.userId===id)!;
 assert.equal(byId(user).canView,true);assert.equal(byId(user).safeToMentionWithoutAdding,true);
 assert.equal(byId(mod).canView,true);assert.equal(byId(mod).threadMember,false);assert.equal(byId(mod).safeToMentionWithoutAdding,false);
 assert.equal(byId(absent).canView,false);
 const unknown=await getDiscordChannelAccess({channelId:channel,userIds:[user]},fixture(12,[],true));
 assert.equal(unknown.users[0].canView,null);assert.equal(unknown.users[0].safeToMentionWithoutAdding,false);
 const denied=await getDiscordChannelAccess({channelId:channel,userIds:[user]},fixture(12,[user],false,true));
 assert.equal(denied.users[0].threadMember,true);assert.equal(denied.users[0].canView,false);
});
test("public thread viewing does not imply joining; paginated results never claim exhaustive access",async()=>{
 const r=await getDiscordChannelAccess({channelId:channel,limit:2},fixture(11,[]));
 assert.ok(r.users.every(u=>u.canView===true&&u.safeToMentionWithoutAdding===false));
 assert.equal(r.hasMore,true);assert.equal(r.nextAfter,mod);assert.equal(r.coverage,"server_member_page");
});


test("posting blocks role mentions and nonmember/unknown user mentions before sending or auditing",async()=>{
 const f=fixture();
 const deps={...f,db:{execute:async()=>{throw new Error("unexpected database write");}} as unknown as NonNullable<Parameters<typeof postOpsDiscordMessage>[1]>["db"]};
 const a={channelId:channel,guildId:guild,requestId:crypto.randomUUID(),reason:"mention check",dryRun:true};
 await assert.rejects(postOpsDiscordMessage({...a,content:`<@&${role}>`},deps),/Role mentions/);
 await assert.rejects(postOpsDiscordMessage({...a,content:`<@${mod}>`},deps),/Thread mention blocked/);
 const allowed=await postOpsDiscordMessage({...a,content:`<@${user}>`},deps);assert.ok("dryRun" in allowed && allowed.dryRun);
});


test("a full thread-member page never treats missing users as confirmed nonmembers or safe mentions",async()=>{
 const ids=Array.from({length:100},(_,i)=>String(BigInt("200000000000000000")+BigInt(i)));
 const r=await getDiscordChannelAccess({channelId:channel,userIds:[user]},fixture(12,ids));
 assert.equal(r.threadMembersComplete,false);assert.equal(r.users[0].threadMember,null);assert.equal(r.users[0].canView,null);assert.equal(r.users[0].safeToMentionWithoutAdding,false);
});

import assert from "node:assert/strict";
import {test,after} from "node:test";
import {randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {listDiscordPins,setDiscordMessagePin} from "./mcp-pins";
const pg=new PGlite();after(()=>pg.close());
const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof setDiscordMessagePin>[1]>["db"];
test("pins paginate by timestamp, enforce permissions/version, verify writes and preserve uncertain retries",async()=>{
 await pg.exec("create table admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,before jsonb,after jsonb,metadata jsonb)");
 const guild="100000000000000001",channel="100000000000000002",id="100000000000000003",bot="100000000000000004";
 const msg={id,channel_id:channel,pinned:false,content:"Instructions",edited_timestamp:null};let writes=0,permissions=((BigInt(1)<<BigInt(51))|BigInt(1024)|BigInt(65536)).toString(),mode="ok",cursor="";
 const fetcher:typeof fetch=async(raw,init)=>{
  const u=new URL(String(raw));if(init?.method){writes++;assert.ok(u.pathname.endsWith(`/messages/pins/${id}`));if(mode==="network")throw Error("network");if(mode==="rate")return new Response(null,{status:429});if(mode!=="ignore")msg.pinned=init.method==="PUT";return new Response(null,{status:204});}
  if(u.pathname.endsWith('/users/@me'))return Response.json({id:bot});
  if(u.pathname.endsWith(`/guilds/${guild}`))return Response.json({id:guild,owner_id:id});
  if(u.pathname.endsWith('/roles'))return Response.json([{id:guild,permissions}]);
  if(u.pathname.endsWith(`/members/${bot}`))return Response.json({user:{id:bot},roles:[]});
  if(u.pathname.endsWith('/messages/pins')){cursor=u.searchParams.get('before')??"";return Response.json({items:[{pinned_at:"2026-09-18T00:00:00.123456+00:00",message:msg}],has_more:!cursor});}
  if(u.pathname.endsWith(`/messages/${id}`))return Response.json(msg);
  return Response.json({id:channel,guild_id:guild,type:0,name:"test",permission_overwrites:[]});
 };
 const deps={db,fetcher,token:"test"};const first=await listDiscordPins({channelId:channel},deps);assert.ok(first.nextBefore);await listDiscordPins({channelId:channel,before:first.nextBefore},deps);assert.equal(cursor,first.nextBefore);
 const a={channelId:channel,guildId:guild,messageId:id,pinned:true,requestId:randomUUID(),reason:"Pin requested instructions"};
 const preview=await setDiscordMessagePin(a,deps);assert.ok("expectedVersion" in preview);assert.equal(writes,0);
 const execute={...a,dryRun:false,expectedVersion:preview.expectedVersion};await setDiscordMessagePin(execute,deps);assert.equal(msg.pinned,true);assert.equal(msg.content,"Instructions");await setDiscordMessagePin(execute,deps);assert.equal(writes,1);
 await assert.rejects(setDiscordMessagePin({...execute,requestId:randomUUID()},deps),/changed since preview/);
 await assert.rejects(setDiscordMessagePin({...a,guildId:bot},deps),/identity mismatch/);
 const remove={...a,pinned:false,requestId:randomUUID()},p=await setDiscordMessagePin(remove,deps);assert.ok("expectedVersion" in p);await setDiscordMessagePin({...remove,dryRun:false,expectedVersion:p.expectedVersion},deps);assert.equal(msg.pinned,false);
 permissions="66560";await assert.rejects(setDiscordMessagePin(a,deps),/Pin Messages/);
 permissions="1024";await assert.rejects(listDiscordPins({channelId:channel},deps),/Read Message History/);
 permissions="8";const latest=await setDiscordMessagePin(a,deps);assert.ok("expectedVersion" in latest);mode="network";const uncertain={...a,requestId:randomUUID(),dryRun:false,expectedVersion:latest.expectedVersion};await assert.rejects(setDiscordMessagePin(uncertain,deps),/uncertain/);const count=writes;assert.equal((await setDiscordMessagePin(uncertain,deps)).state,"uncertain");assert.equal(writes,count);
 mode="rate";assert.equal((await setDiscordMessagePin({...uncertain,requestId:randomUUID()},deps)).state,"rejected");mode="ignore";await assert.rejects(setDiscordMessagePin({...uncertain,requestId:randomUUID()},deps),/uncertain/);
});

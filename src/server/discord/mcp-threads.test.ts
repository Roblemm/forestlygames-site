import assert from "node:assert/strict";
import {test,after} from "node:test";
import {randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {createDiscordThread,listDiscordChildThreads} from "./mcp-threads";
const pg=new PGlite();after(()=>pg.close());
const guild="100000000000000001",parent="100000000000000002",other="100000000000000003",first="100000000000000004",second="100000000000000005",message="100000000000000006",tag="100000000000000007";
const thread=(id:string,p=parent,type=11)=>({id,guild_id:guild,parent_id:p,type,name:id,thread_metadata:{archived:false,locked:false,archive_timestamp:"2026-09-01T12:00:00.000Z"}});
test("child listing filters the parent, paginates active/archives and preserves permission failures",async()=>{
 const fetcher:typeof fetch=async(raw,init)=>{
  assert.equal(init?.method,"GET");assert.equal(init.redirect,"manual");const u=new URL(String(raw));
  if(u.pathname.endsWith(`/channels/${parent}`))return Response.json({id:parent,guild_id:guild,type:0,name:"parent"});
  if(u.pathname.endsWith('/threads/active'))return Response.json({threads:[thread(second),thread(first),thread(message,other)]});
  if(u.pathname.endsWith('/archived/private'))return Response.json({}, {status:403});
  assert.equal(u.searchParams.get('limit'),'1');return Response.json({threads:[thread(first)],has_more:true});
 };
 const deps={fetcher,token:"test"};
 const a=await listDiscordChildThreads({parentChannelId:parent,limit:1},deps);assert.deepEqual(a.threads.map(t=>t.id),[first]);assert.equal(a.nextCursor,first);
 const b=await listDiscordChildThreads({parentChannelId:parent,limit:1,cursor:a.nextCursor},deps);assert.deepEqual(b.threads.map(t=>t.id),[second]);assert.equal(b.hasMore,false);
 const c=await listDiscordChildThreads({parentChannelId:parent,mode:"archived_public",limit:1},deps);assert.equal(c.nextCursor,"2026-09-01T12:00:00.000Z");
 await assert.rejects(listDiscordChildThreads({parentChannelId:parent,mode:"archived_private"},deps),/HTTP 403/);
});
test("creation previews, routes text/private/message/forum correctly, and audits/replays without duplicates",async()=>{
 await pg.exec('CREATE TABLE admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,metadata jsonb,after jsonb)');
 let parentType=0,sends=0,mode="ok",lastBody:{type?:number;invitable?:boolean;message?:{allowed_mentions:unknown};applied_tags?:string[]}={};const paths:string[]=[];
 const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof createDiscordThread>[1]>["db"];
 const fetcher:typeof fetch=async(raw,init)=>{
  const path=new URL(String(raw)).pathname;paths.push(path);
  if(init?.method==="GET")return Response.json(path.includes('/messages/')?{id:message,channel_id:parent}:{id:parent,guild_id:guild,type:parentType,name:"parent",flags:parentType===15?16:0,available_tags:[{id:tag,name:"work"}]});
  sends++;lastBody=JSON.parse(String(init?.body));if(mode==="timeout")throw Error("timeout");if(mode==="rate")return Response.json({retry_after:2},{status:429});
  return Response.json(thread(first,parent,lastBody.type??(parentType===5?10:11)));
 };
 const deps={db,fetcher,token:"test"};const a={parentChannelId:parent,name:"Work",reason:"Requested thread",requestId:randomUUID(),dryRun:false};
 await createDiscordThread({...a,dryRun:true},deps);assert.equal(sends,0);
 const result=await createDiscordThread({...a,visibility:"private"},deps);assert.equal(result.state,"complete");assert.equal(lastBody.type,12);assert.equal(lastBody.invitable,false);
 assert.equal((await createDiscordThread({...a,visibility:"private"},deps)).replayed,true);assert.equal(sends,1);
 await assert.rejects(createDiscordThread({...a,name:"different"},deps),/different operation/);
 parentType=5;await createDiscordThread({...a,requestId:randomUUID(),sourceMessageId:message},deps);assert.ok(paths.at(-1)?.endsWith(`/messages/${message}/threads`));
 parentType=15;await assert.rejects(createDiscordThread({...a,requestId:randomUUID(),starterContent:"Hello"},deps),/requires a tag/);
 await createDiscordThread({...a,requestId:randomUUID(),starterContent:"Hello",appliedTagIds:[tag]},deps);assert.deepEqual(lastBody.message?.allowed_mentions,{parse:[],replied_user:false});assert.deepEqual(lastBody.applied_tags,[tag]);
 const before=sends;await assert.rejects(createDiscordThread({...a,requestId:randomUUID(),starterContent:`Hi <@${message}>`,appliedTagIds:[tag]},deps),/mentions/);assert.equal(sends,before);
 parentType=0;mode="timeout";const uncertain={...a,requestId:randomUUID()};await assert.rejects(createDiscordThread(uncertain,deps),/uncertain/);assert.equal((await createDiscordThread(uncertain,deps)).state,"uncertain");assert.equal(sends,before+1);
 mode="rate";const rate=await createDiscordThread({...a,requestId:randomUUID()},deps);assert.equal(rate.state,"rejected");assert.equal(rate.retryAfterSeconds,2);
});

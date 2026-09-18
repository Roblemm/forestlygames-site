import assert from "node:assert/strict";
import {test,after} from "node:test";
import {randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {listDiscordRoles,getDiscordMemberRoles,changeDiscordMemberRole} from "./mcp-roles";
const pg=new PGlite();after(()=>pg.close());
const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof changeDiscordMemberRole>[1]>["db"];
test("member role mutations enforce hierarchy/state, preserve other roles and never repeat uncertain writes",async()=>{
 await pg.exec("create table admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,before jsonb,after jsonb,metadata jsonb)");
 const guild="100000000000000001",bot="100000000000000002",user="100000000000000003",top="100000000000000004",role="100000000000000005",unrelated="100000000000000006";
 const roles=[{id:guild,name:"everyone",position:0,permissions:"0",managed:false},{id:top,name:"Truboo",position:10,permissions:"268435456",managed:true},{id:role,name:"Tester",position:2,permissions:"1024",managed:false}];
 let current=[unrelated],writes=0,mode="ok";
 const fetcher:typeof fetch=async(raw,init)=>{
  const url=String(raw);if(init?.method){writes++;assert.ok(url.endsWith(`/members/${user}/roles/${role}`));assert.ok(["PUT","DELETE"].includes(init.method));if(mode==="network")throw Error("network");if(mode==="rate")return new Response(null,{status:429,headers:{"retry-after":"3"}});current=init.method==="PUT"?[...new Set([...current,role])]:current.filter(r=>r!==role);return new Response(null,{status:204});}
  if(url.endsWith('/users/@me'))return Response.json({id:bot});if(url.endsWith('/roles'))return Response.json(roles);if(url.endsWith(`/members/${bot}`))return Response.json({user:{id:bot},roles:[top]});return Response.json({user:{id:user},roles:current});
 };
 const deps={db,fetcher,token:"test"};
 assert.equal((await listDiscordRoles({guildId:guild},deps)).roles.find(r=>r.id===role)?.manageableByTruboo,true);
 assert.deepEqual((await getDiscordMemberRoles({guildId:guild,userId:user},deps)).member.roles,[unrelated]);
 const a={guildId:guild,userId:user,roleId:role,action:"add",requestId:randomUUID(),reason:"Owner requested tester access"};
 const preview=await changeDiscordMemberRole(a,deps);assert.ok("expectedVersion" in preview);assert.equal(writes,0);
 const execute={...a,dryRun:false,expectedVersion:preview.expectedVersion};await changeDiscordMemberRole(execute,deps);assert.deepEqual(current,[unrelated,role]);await changeDiscordMemberRole(execute,deps);assert.equal(writes,1);
 await assert.rejects(changeDiscordMemberRole({...execute,requestId:randomUUID()},deps),/changed since preview/);
 await assert.rejects(changeDiscordMemberRole({...execute,action:"remove"},deps),/different operation/);
 const removal={...a,action:"remove",requestId:randomUUID()};const p=await changeDiscordMemberRole(removal,deps);assert.ok("expectedVersion" in p);await changeDiscordMemberRole({...removal,dryRun:false,expectedVersion:p.expectedVersion},deps);assert.deepEqual(current,[unrelated]);
 for(const roleId of [guild,top,"100000000000000099"]){await assert.rejects(changeDiscordMemberRole({...a,roleId},deps));}
 roles[2].managed=true;await assert.rejects(changeDiscordMemberRole(a,deps),/Manage Roles/);roles[2].managed=false;
 roles[2].position=11;await assert.rejects(changeDiscordMemberRole(a,deps),/Manage Roles/);roles[2].position=2;
 roles[1].permissions="0";await assert.rejects(changeDiscordMemberRole(a,deps),/Manage Roles/);roles[1].permissions="268435456";
 const last=await changeDiscordMemberRole(a,deps);assert.ok("expectedVersion" in last);mode="network";const uncertain={...a,requestId:randomUUID(),dryRun:false,expectedVersion:last.expectedVersion};await assert.rejects(changeDiscordMemberRole(uncertain,deps),/uncertain/);const count=writes;assert.equal((await changeDiscordMemberRole(uncertain,deps)).state,"uncertain");assert.equal(writes,count);
 mode="rate";const rate=await changeDiscordMemberRole({...uncertain,requestId:randomUUID()},deps);assert.equal(rate.state,"rejected");
});

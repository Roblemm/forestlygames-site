import assert from "node:assert/strict";
import {test,after} from "node:test";
import {randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {addDiscordReaction} from "./mcp-reactions";
import {discordAddReactionInput,normalizeDiscordReactionEmoji} from "../../lib/discord-mcp-contract";
const pg=new PGlite();after(()=>pg.close());
const channel="100000000000000001",guild="100000000000000002",message="100000000000000003";
test("emoji validation accepts Unicode sequences and custom markup without arbitrary paths",()=>{
 const a={channelId:channel,messageId:message,requestId:randomUUID(),reason:"test"};
 for(const emoji of ["👍","👍🏽","❤️","👨‍👩‍👧‍👦","🇺🇸","1️⃣","party:100000000000000005","<:party:100000000000000005>","<a:party:100000000000000005>"])assert.equal(discordAddReactionInput.safeParse({...a,emoji}).success,true,emoji);
 for(const emoji of ["",":thumbsup:","hello","👍👍","../@me","%F0%9F%91%8D","https://example.com","party:123"])assert.equal(discordAddReactionInput.safeParse({...a,emoji}).success,false,emoji);
 assert.equal(normalizeDiscordReactionEmoji("<a:party:100000000000000005>"),"party:100000000000000005");
});
test("reaction preflight, encoded PUT, audit/replay, rejection and uncertain outcome",async()=>{
 await pg.exec('CREATE TABLE admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,metadata jsonb,after jsonb)');
 const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof addDiscordReaction>[1]>["db"];
 let mode="ok",writes=0;const paths:string[]=[];
 const fetcher:typeof fetch=async(raw,init)=>{
  const path=String(raw);assert.equal(init?.redirect,"manual");
  if(init?.method!=="PUT"){
   if(path.endsWith(`/channels/${channel}`))return Response.json({id:channel,guild_id:guild,type:11});
   if(mode==="missing")return Response.json({},{status:404});
   return Response.json({id:message,channel_id:mode==="wrong"?guild:channel,author:{id:"100000000000000099"}});
  }
  writes++;paths.push(path);assert.equal(init.body,undefined);assert.ok(path.endsWith('/@me'));
  if(mode==="network")throw Error("private token");
  if(mode==="rate")return Response.json({retry_after:3,code:20028},{status:429});
  if(mode==="emoji")return Response.json({code:10014},{status:400});
  return new Response(null,{status:204});
 };
 const deps={db,fetcher,token:"test"},a={channelId:channel,guildId:guild,messageId:message,emoji:"👍🏽",requestId:randomUUID(),reason:"requested reaction",dryRun:false};
 const preview=await addDiscordReaction({...a,dryRun:true},deps);assert.ok("dryRun" in preview);assert.equal(preview.dryRun,true);assert.equal(writes,0);assert.equal((await pg.query('select * from admin_activity_log')).rows.length,0);
 assert.equal((await addDiscordReaction(a,deps)).state,"complete");assert.ok(paths[0].includes(`/reactions/${encodeURIComponent(a.emoji)}/@me`));
 assert.equal((await addDiscordReaction(a,deps)).replayed,true);assert.equal(writes,1);
 await assert.rejects(addDiscordReaction({...a,emoji:"❤️"},deps),/different operation/);
 await addDiscordReaction({...a,requestId:randomUUID(),emoji:"<a:party:100000000000000005>"},deps);assert.ok(paths[1].includes('/reactions/party%3A100000000000000005/@me'));
 for(mode of ["missing","wrong"])await assert.rejects(addDiscordReaction({...a,requestId:randomUUID()},deps));assert.equal(writes,2);
 mode="ok";await assert.rejects(addDiscordReaction({...a,requestId:randomUUID(),guildId:channel},deps),/identity mismatch/);
 mode="rate";const rate=await addDiscordReaction({...a,requestId:randomUUID()},deps);assert.equal(rate.state,"rejected");assert.ok("retryAfterSeconds" in rate);assert.equal(rate.retryAfterSeconds,3);
 mode="emoji";const invalid=await addDiscordReaction({...a,requestId:randomUUID()},deps);assert.ok("discordCode" in invalid);assert.equal(invalid.discordCode,10014);
 mode="network";const uncertain={...a,requestId:randomUUID()};await assert.rejects(addDiscordReaction(uncertain,deps),/uncertain/);const count=writes;assert.equal((await addDiscordReaction(uncertain,deps)).state,"uncertain");assert.equal(writes,count);
});

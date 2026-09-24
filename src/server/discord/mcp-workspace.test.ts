import assert from "node:assert/strict";
import {test,after} from "node:test";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {indexHiringThreads,parseApplicantThread} from "./hiring-index";
import {checkApplicationThread,listHiringApplicants,getHiringApplicant,addApplicantNote} from "./mcp-hiring";
import {updateDiscordThread,reviewHiringApplicant,threadVersion} from "./mcp-thread-updates";
import {getLiveDiscordMessage,listLiveDiscordMessages,listLiveChannels,listDiscordReactors} from "./mcp-live";
import {HIRING_GUILD,APPLICATION_PARENT,CAREERS_PARENT,applicantReviewInput} from "../../lib/discord-workspace-contract";
const pg=new PGlite();after(()=>pg.close());
const id="100000000000000001",other="100000000000000002";
const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof updateDiscordThread>[1]>["db"];
test("applicant index follows queue/rating names, filters SQL and retains private notes with idempotency",async()=>{
 await pg.exec(readFileSync("drizzle/0026_discord_hiring.sql","utf8"));
 await pg.exec('CREATE TABLE admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,before jsonb,after jsonb,metadata jsonb);CREATE TABLE discord_channels(id text primary key,guild_id text,name text,is_archived boolean,updated_at timestamptz)');
 const thread={id,type:12,parent_id:APPLICATION_PARENT,name:"💎-📁-t1-r9-alex-scripter",thread_metadata:{archived:false}};
 const parsed=parseApplicantThread(thread);assert.equal(parsed.queued,true);assert.equal(parsed.role,"scripter");assert.equal(parsed.tier,1);assert.equal(parsed.rating,9);
 assert.equal(parseApplicantThread({...thread,name:"rawusername-123"}).role,null);
 await indexHiringThreads(HIRING_GUILD,[thread,{...thread,id:other,name:"🔵-sam-builder"},{...thread,id:"100000000000000009",parent_id:CAREERS_PARENT}],db);
 let list=await listHiringApplicants({queued:true,role:"Scripter",minRating:8},db);assert.equal(list.applicants.length,1);assert.equal(list.applicants[0].thread_id,id);
 assert.equal((await listHiringApplicants({role:"%"},db)).applicants.length,0);
 assert.equal((await listHiringApplicants({sort:"role",limit:1},db)).nextOffset,1);
 const note={threadId:id,note:"Strong systems portfolio; prefers part-time work.",requestId:randomUUID(),reason:"Requested reviewer note",dryRun:false};
 assert.equal((await addApplicantNote({...note,dryRun:true},db)).dryRun,true);
 await addApplicantNote(note,db);assert.equal((await addApplicantNote(note,db)).replayed,true);await assert.rejects(addApplicantNote({...note,note:"Changed"},db),/different operation/);
 await indexHiringThreads(HIRING_GUILD,[{...thread,name:"⭐-📁-t2-r8-alex-scripter"}],db);
 const read=await getHiringApplicant({threadId:id},db);assert.equal(read.notes.length,1);assert.equal(read.applicant.rating,8);
 list=await listHiringApplicants({query:"part-time",queued:true},db);assert.equal(list.applicants.length,1);assert.equal(list.applicants[0].note_count,1);
 await addApplicantNote({...note,requestId:randomUUID(),note:"Second note"},db);
 const first=await getHiringApplicant({threadId:id,noteLimit:1},db);assert.ok(first.nextNoteBefore);const second=await getHiringApplicant({threadId:id,noteLimit:1,noteBefore:first.nextNoteBefore},db);assert.equal(second.notes.length,1);assert.notEqual(first.notes[0].id,second.notes[0].id);
});
test("thread edits/reviews preview, preserve state, reject stale/nonthread targets and reconcile uncertain writes",async()=>{
 let thread={id,guild_id:HIRING_GUILD,parent_id:APPLICATION_PARENT,type:12,name:"✅-📁-t2-r8-alex-scripter",thread_metadata:{archived:false,locked:false}};
 let writes=0,mode="ok";const bodies:Record<string,unknown>[]=[];
 const fetcher:typeof fetch=async(_url,init)=>{
  if(init?.method!=="PATCH")return Response.json(thread);
  writes++;const patch=JSON.parse(String(init.body));bodies.push(patch);if(mode==="network")throw Error("network");if(mode==="rate")return Response.json({retry_after:4},{status:429});
  thread={...thread,name:patch.name??thread.name,thread_metadata:{archived:patch.archived??thread.thread_metadata.archived,locked:patch.locked??thread.thread_metadata.locked}};return Response.json(thread);
 };
 const deps={db,fetcher,token:"truboo"},a={threadId:id,action:"rate",rating:10,requestId:randomUUID(),reason:"Owner requested review",dryRun:true};
 const preview=await reviewHiringApplicant(a,deps);assert.ok("expectedVersion" in preview);assert.ok("proposed" in preview);assert.ok(preview.proposed);assert.equal(preview.proposed.name,"✅-📁-t2-r10-alex-scripter");assert.equal(writes,0);
 const execute={...a,expectedVersion:preview.expectedVersion,dryRun:false};await reviewHiringApplicant(execute,deps);await reviewHiringApplicant(execute,deps);assert.equal(writes,1);
 await assert.rejects(reviewHiringApplicant({...execute,rating:1},deps),/different operation/);
 await assert.rejects(reviewHiringApplicant({...execute,requestId:randomUUID()},deps),/changed since preview/);
 thread={...thread,parent_id:CAREERS_PARENT};await assert.rejects(reviewHiringApplicant({...a,requestId:randomUUID()},deps),/not an application/);
 const close={threadId:id,archived:true,locked:true,expectedVersion:threadVersion(thread),requestId:randomUUID(),reason:"Close old career post",dryRun:false};await updateDiscordThread(close,deps);assert.equal(thread.thread_metadata.archived,true);assert.deepEqual(bodies.at(-1),{archived:true,locked:true});
 await assert.rejects(updateDiscordThread({threadId:id,name:"New name",requestId:randomUUID(),reason:"rename"},deps),/archived/);
 mode="network";const uncertain={threadId:id,archived:false,expectedVersion:threadVersion(thread),requestId:randomUUID(),reason:"reopen",dryRun:false};await assert.rejects(updateDiscordThread(uncertain,deps),/uncertain/);const count=writes;assert.equal((await updateDiscordThread(uncertain,deps)).state,"uncertain");assert.equal(writes,count);
 mode="rate";const rate=await updateDiscordThread({...uncertain,requestId:randomUUID()},deps);assert.ok("retryAfterSeconds" in rate);assert.equal(rate.retryAfterSeconds,4);
 thread={...thread,type:15};await assert.rejects(updateDiscordThread({...close,dryRun:true,expectedVersion:undefined},deps),/existing thread/);
 assert.equal(applicantReviewInput.safeParse({...a,rating:11}).success,false);assert.equal(applicantReviewInput.safeParse({...a,action:"rename",rating:undefined}).success,false);
});
test("live messages expose reactions and paginated reactors without writes; channel discovery stays guild-specific",async()=>{
 let mode="ok";const urls:string[]=[];
 const fetcher:typeof fetch=async(raw,init)=>{
  assert.equal(init?.method,undefined);const url=new URL(String(raw));urls.push(String(url));
  if(mode==="missing")return Response.json({},{status:404});
  if(url.pathname.endsWith('/channels'))return Response.json([{id,name:"careers",type:15,guild_id:HIRING_GUILD},{id:other,name:"other",type:0,guild_id:"100000000000000099"}]);
  if(url.pathname.endsWith('/threads/active'))return Response.json({threads:[]});
  if(url.pathname.includes('/reactions/'))return Response.json([{id:other,username:"reviewer"}]);
  if(url.pathname.includes('/messages/'))return Response.json({id:other,channel_id:id,content:"Context",reactions:[{emoji:{id:null,name:"👍"},count:3,count_details:{normal:2,burst:1},me:true}]});
  return Response.json({id,guild_id:HIRING_GUILD,type:0,name:"target"});
 };
 const deps={fetcher,token:"test"};const m=await getLiveDiscordMessage({channelId:id,messageId:other,guildId:HIRING_GUILD},deps);assert.equal(m.reactions[0].count,3);assert.equal(m.reactions[0].reactedByTruboo,true);assert.equal(m.reactions[0].burstCount,1);
 const page=await listDiscordReactors({channelId:id,messageId:other,emoji:"<a:wave:100000000000000005>",limit:1},deps);assert.equal(page.nextAfter,other);assert.ok(urls.at(-1)!.includes('wave%3A100000000000000005'));
 const channels=await listLiveChannels({guildId:HIRING_GUILD},deps);assert.equal(channels.channels.length,1);
 await assert.rejects(getLiveDiscordMessage({channelId:id,messageId:other,guildId:"100000000000000099"},deps),/identity mismatch/);
 mode="missing";await assert.rejects(getLiveDiscordMessage({channelId:id,messageId:other},deps),/404/);
});

test("live message timeline pages older messages and rejects forum parents",async()=>{
 let type=11,query="";
 const fetcher:typeof fetch=async(raw)=>{const u=new URL(String(raw));if(u.pathname.endsWith('/messages')){query=u.search;return Response.json([{id:other,channel_id:id,content:"fresh"}]);}return Response.json({id,guild_id:HIRING_GUILD,type,name:"thread"});};
 const a={channelId:id,guildId:HIRING_GUILD,limit:1,before:"100000000000000009"};const result=await listLiveDiscordMessages(a,{fetcher,token:"test"});assert.equal(result.nextBefore,other);assert.ok(query.includes('before=100000000000000009'));type=15;await assert.rejects(listLiveDiscordMessages(a,{fetcher,token:"test"}),/forum parents/);
});

test("application check distinguishes missing index, unrecognized name and stale record",async()=>{
 const thread={id:"100000000000000088",guild_id:HIRING_GUILD,parent_id:APPLICATION_PARENT,type:12,name:"ticket-001",thread_metadata:{archived:false}};
 const deps={token:"test",fetcher:(async()=>Response.json(thread)) as typeof fetch};
 let check=await checkApplicationThread({threadId:thread.id},db,deps);
 assert.equal(check.needsIndex,true);assert.equal(check.needsRename,true);
 await indexHiringThreads(HIRING_GUILD,[thread],db);
 check=await checkApplicationThread({threadId:thread.id},db,deps);assert.equal(check.indexed,true);assert.equal(check.needsRename,true);assert.equal(check.indexMatchesLive,true);
 assert.ok((await listHiringApplicants({needsRename:true},db)).applicants.some(r=>r.thread_id===thread.id));
 thread.name="🔵-alex-builder";
 check=await checkApplicationThread({threadId:thread.id},db,deps);assert.equal(check.needsRename,false);assert.equal(check.indexMatchesLive,false);
 await getHiringApplicant({threadId:thread.id,refresh:true},db,deps);
 check=await checkApplicationThread({threadId:thread.id},db,deps);assert.equal(check.indexMatchesLive,true);
 thread.parent_id=CAREERS_PARENT;await assert.rejects(checkApplicationThread({threadId:thread.id},db,deps),/Not an application thread/);
});

test("forum tags validate parent membership, replace/clear, detect stale tags and require archived reopen",async()=>{
 const tag="100000000000000050",tag2="100000000000000051";
 let thread={id,guild_id:HIRING_GUILD,parent_id:CAREERS_PARENT,type:11,name:"Job",applied_tags:[tag],thread_metadata:{archived:false,locked:false}};
 let parentType=15,writes=0,ignoreTags=false;
 const fetcher:typeof fetch=async(url,init)=>{
  if(String(url).endsWith(CAREERS_PARENT))return Response.json({id:CAREERS_PARENT,guild_id:HIRING_GUILD,type:parentType,name:"Careers",available_tags:[{id:tag,name:"Open"},{id:tag2,name:"Closed"}]});
  if(init?.method==="PATCH"){writes++;const patch=JSON.parse(String(init.body));thread={...thread,applied_tags:ignoreTags?thread.applied_tags:patch.applied_tags??thread.applied_tags,thread_metadata:{...thread.thread_metadata,archived:patch.archived??thread.thread_metadata.archived}};}
  return Response.json(thread);
 };
 const deps={db,fetcher,token:"test"},a={threadId:id,appliedTagIds:[tag2],requestId:randomUUID(),reason:"Update job tags"};
 const preview=await updateDiscordThread(a,deps);assert.ok("expectedVersion" in preview);assert.deepEqual(preview.proposed,{applied_tags:[tag2]});assert.equal(writes,0);
 const execute={...a,dryRun:false,expectedVersion:preview.expectedVersion};await updateDiscordThread(execute,deps);assert.deepEqual(thread.applied_tags,[tag2]);await updateDiscordThread(execute,deps);assert.equal(writes,1);
 await assert.rejects(updateDiscordThread({...execute,requestId:randomUUID()},deps),/changed since preview/);
 await assert.rejects(updateDiscordThread({...a,appliedTagIds:[other]},deps),/not available/);
 await assert.rejects(updateDiscordThread({...a,appliedTagIds:[tag,tag]},deps),/Duplicate/);
 await assert.rejects(updateDiscordThread({...a,appliedTagIds:Array(6).fill(tag)},deps));
 parentType=0;await assert.rejects(updateDiscordThread(a,deps),/forum\/media/);parentType=15;
 thread.thread_metadata.archived=true;await assert.rejects(updateDiscordThread(a,deps),/archived/);
 await updateDiscordThread({...a,appliedTagIds:[],archived:false,dryRun:false,requestId:randomUUID(),expectedVersion:threadVersion(thread)},deps);assert.deepEqual(thread.applied_tags,[]);assert.equal(thread.thread_metadata.archived,false);
 ignoreTags=true;await assert.rejects(updateDiscordThread({...a,dryRun:false,requestId:randomUUID(),expectedVersion:threadVersion(thread)},deps),/uncertain/);
});

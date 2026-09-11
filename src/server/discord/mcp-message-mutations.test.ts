import assert from "node:assert/strict";
import {test,after} from "node:test";
import {randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {mutateOwnDiscordMessage} from "./mcp-message-mutations";
const pg=new PGlite();after(()=>pg.close());
const bot="100000000000000001",guild="100000000000000002",channel="100000000000000003",id="100000000000000004",file="100000000000000005";
test("own-message preview, content/file edits, version conflicts, deletion and durable retries",async()=>{
 await pg.exec('CREATE TABLE admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,before jsonb,metadata jsonb,after jsonb)');
 let message={id,channel_id:channel,author:{id:bot},type:0,content:'Before',timestamp:'2026-09-11T00:00:00Z',edited_timestamp:null as string|null,attachments:[{id:file,filename:'image.png',size:10}],embeds:[] as unknown[],components:[] as unknown[],webhook_id:undefined as string|undefined};
 let mode='ok',mutations=0,channelType=0;
 const bodies:Record<string,unknown>[]=[];
 const fetcher:typeof fetch=async(raw,init)=>{
  const path=new URL(String(raw)).pathname;assert.equal(init?.redirect,'manual');
  if(!init?.method){
   if(path.endsWith('/users/@me'))return Response.json({id:bot});
   if(path.endsWith(`/channels/${channel}`))return Response.json({id:channel,guild_id:guild,type:channelType});
   if(mode==='missing')return Response.json({code:10008},{status:404});
   return Response.json(message);
  }
  mutations++;if(mode==='timeout')throw Error('network');if(mode==='rate')return Response.json({retry_after:3},{status:429});
  if(init.method==='DELETE')return new Response(null,{status:204});
  assert.equal(init.method,'PATCH');const body=JSON.parse(String(init.body));bodies.push(body);
  assert.deepEqual(body.allowed_mentions,{parse:[],replied_user:false});
  message={...message,content:body.content??message.content,attachments:body.attachments===undefined?message.attachments:message.attachments.filter(a=>body.attachments.some((keep:{id:string})=>keep.id===a.id)),edited_timestamp:'2026-09-11T01:00:00Z'};
  return Response.json(message);
 };
 const deps={db:drizzle(pg) as unknown as NonNullable<Parameters<typeof mutateOwnDiscordMessage>[2]>['db'],fetcher,token:'test-token'};
 const base={channelId:channel,messageId:id,reason:'Requested correction',requestId:randomUUID()};
 const preview=await mutateOwnDiscordMessage({...base,content:'After'},'edit',deps);assert.ok('expectedVersion' in preview);assert.equal(mutations,0);
 const edit={...base,content:'After',dryRun:false,expectedVersion:preview.expectedVersion};
 assert.equal((await mutateOwnDiscordMessage(edit,'edit',deps)).state,'complete');assert.equal(message.attachments.length,1);assert.equal(bodies[0].attachments,undefined);
 assert.equal((await mutateOwnDiscordMessage(edit,'edit',deps)).replayed,true);assert.equal(mutations,1);
 await assert.rejects(mutateOwnDiscordMessage({...edit,content:'Changed payload'},'edit',deps),/different operation/);
 await assert.rejects(mutateOwnDiscordMessage({...edit,requestId:randomUUID()},'edit',deps),/changed since preview/);
 const removePreview=await mutateOwnDiscordMessage({...base,retainAttachmentIds:[]},'edit',deps);assert.ok('expectedVersion' in removePreview);
 await mutateOwnDiscordMessage({...base,requestId:randomUUID(),retainAttachmentIds:[],expectedVersion:removePreview.expectedVersion,dryRun:false},'edit',deps);assert.equal(message.attachments.length,0);
 message.author.id='100000000000000009';await assert.rejects(mutateOwnDiscordMessage(base,'delete',deps),/Only messages authored/);message.author.id=bot;
 message.webhook_id='100000000000000008';await assert.rejects(mutateOwnDiscordMessage(base,'delete',deps),/webhook/);message.webhook_id=undefined;
 mode='missing';await assert.rejects(mutateOwnDiscordMessage(base,'delete',deps),/HTTP 404/);mode='ok';
 channelType=12;message.id=channel;await assert.rejects(mutateOwnDiscordMessage({...base,messageId:channel},'delete',deps),/Thread starter/);message.id=id;channelType=0;
 const delPreview=await mutateOwnDiscordMessage(base,'delete',deps);assert.ok('expectedVersion' in delPreview);
 const del={...base,requestId:randomUUID(),expectedVersion:delPreview.expectedVersion,dryRun:false};
 assert.equal((await mutateOwnDiscordMessage(del,'delete',deps)).state,'complete');const count=mutations;
 mode='missing';assert.equal((await mutateOwnDiscordMessage(del,'delete',deps)).replayed,true);assert.equal(mutations,count);
 mode='timeout';const uncertain={...del,requestId:randomUUID()};await assert.rejects(mutateOwnDiscordMessage(uncertain,'delete',deps),/uncertain/);assert.equal((await mutateOwnDiscordMessage(uncertain,'delete',deps)).state,'uncertain');assert.equal(mutations,count+1);
 mode='rate';const rate=await mutateOwnDiscordMessage({...del,requestId:randomUUID()},'delete',deps);assert.equal(rate.state,'rejected');assert.equal(rate.retryAfterSeconds,3);
});

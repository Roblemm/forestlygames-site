import assert from 'node:assert/strict';import {test}from 'node:test';import worker from './index';
test('scheduler refuses unauthenticated calls, disabled operation and redirects without forwarding secrets',async()=>{
 const saved=globalThis.fetch;let calls=0;
 const env={ARCHIVE_SYNC_URL:'https://www.forestlygames.com/api/cron/discord-archive-sync',CRON_SECRET:'test-secret',ARCHIVE_SCHEDULER_ENABLED:'true'};
 const req=(auth=true)=>new Request('https://scheduler.test/run',{method:'POST',headers:auth?{authorization:'Bearer test-secret'}:{}});
 try{
 globalThis.fetch=async(_url,init)=>{calls++;assert.equal(init?.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://unexpected.test'}})};
 assert.equal((await worker.fetch(req(false),env)).status,401);assert.equal(calls,0);
 assert.equal((await worker.fetch(req(),{...env,ARCHIVE_SCHEDULER_ENABLED:'false'})).status,200);assert.equal(calls,0);
 assert.equal((await worker.fetch(req(),env)).status,502);assert.equal(calls,2);
 globalThis.fetch=async()=>new Response('{"state":"disabled"}',{status:200});
 assert.deepEqual(await(await worker.fetch(req(),env)).json(),{state:'complete',upstreamStatus:200,videoSummaries:'disabled'});
 }finally{globalThis.fetch=saved;}
});

test('each configured guild gets a sequential call even when one fails',async()=>{
 const saved=globalThis.fetch;const seen:string[]=[];let active=0;
 const env={ARCHIVE_SYNC_URL:'https://www.forestlygames.com/api/cron/discord-archive-sync',CRON_SECRET:'test',ARCHIVE_SCHEDULER_ENABLED:'true',ARCHIVE_SYNC_GUILD_IDS:'850543329037123585,1456519652279586992,1404468879534723072'};
 try{globalThis.fetch=async(raw)=>{const url=new URL(String(raw));if(url.pathname.endsWith('discord-video-summaries'))return Response.json({state:'disabled'});assert.equal(active,0);active++;await new Promise(r=>setTimeout(r,1));seen.push(url.searchParams.get('guildId')!);active--;return new Response(null,{status:seen.length===1?503:200});};
 const r=await worker.fetch(new Request('https://scheduler.test/run',{method:'POST',headers:{authorization:'Bearer test'}}),env);assert.equal(r.status,502);assert.deepEqual(seen,env.ARCHIVE_SYNC_GUILD_IDS.split(','));
 }finally{globalThis.fetch=saved;}
});

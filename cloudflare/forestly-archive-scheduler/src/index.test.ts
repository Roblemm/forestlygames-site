import assert from 'node:assert/strict';import {test}from 'node:test';import worker from './index';
test('scheduler refuses unauthenticated calls, expiry and redirects without forwarding secrets',async()=>{
 const saved=globalThis.fetch;let calls=0;
 const env={ARCHIVE_SYNC_URL:'https://www.forestlygames.com/api/cron/discord-archive-sync',CRON_SECRET:'test-secret',ARCHIVE_SCHEDULER_ENABLED:'true',ARCHIVE_SCHEDULER_STOP_AT:'2099-01-01T00:00:00Z'};
 const req=(auth=true)=>new Request('https://scheduler.test/run',{method:'POST',headers:auth?{authorization:'Bearer test-secret'}:{}});
 try{
 globalThis.fetch=async(_url,init)=>{calls++;assert.equal(init?.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://unexpected.test'}})};
 assert.equal((await worker.fetch(req(false),env)).status,401);assert.equal(calls,0);
 assert.equal((await worker.fetch(req(),{...env,ARCHIVE_SCHEDULER_STOP_AT:'2000-01-01T00:00:00Z'})).status,200);assert.equal(calls,0);
 assert.equal((await worker.fetch(req(),env)).status,502);assert.equal(calls,1);
 globalThis.fetch=async()=>new Response('{}',{status:200});
 assert.deepEqual(await(await worker.fetch(req(),env)).json(),{state:'complete',upstreamStatus:200});
 }finally{globalThis.fetch=saved;}
});

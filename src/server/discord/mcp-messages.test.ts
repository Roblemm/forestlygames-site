import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import {postOpsDiscordMessage} from './mcp-messages';
import {discordMcpDestination as dest, discordPostMessageInput} from '../../lib/discord-mcp-contract';
const pg=new PGlite();after(()=>pg.close());
test('Discord destination verification, previews, audit/replay, rejection and uncertain outcomes',async()=>{
 await pg.exec('CREATE TABLE admin_activity_log(id uuid primary key,actor_label text,actor_user_id text,event_type text,summary text,target_type text,target_id text,metadata jsonb,after jsonb)');
 let sends=0,mode='ok';
 const fetcher:typeof fetch=async(_url,init)=>{assert.equal(init?.redirect,'manual');if(init?.method!=='POST')return Response.json({id:dest.channelId,guild_id:dest.guildId,type:0,name:'logs'});sends++;const body=JSON.parse(init.body as string);assert.deepEqual(body.allowed_mentions,{parse:[],replied_user:false});if(mode==='timeout')throw Error('secret-token');if(mode==='rate')return Response.json({retry_after:2},{status:429});return Response.json({id:'1550000000000000000',channel_id:dest.channelId});};
 const deps={db:drizzle(pg) as unknown as NonNullable<Parameters<typeof postOpsDiscordMessage>[1]>["db"],fetcher,token:'secret-token'};
 const a={channelId:dest.channelId,content:'Test @everyone',reason:'Test',requestId:randomUUID(),dryRun:false};
 await assert.rejects(postOpsDiscordMessage({...a,channelId:'111111111111111111'},deps));assert.equal(sends,0);
 await postOpsDiscordMessage({...a,dryRun:true},deps);assert.equal(sends,0);assert.equal((await pg.query('select * from admin_activity_log')).rows.length,0);
 assert.equal((await postOpsDiscordMessage(a,deps)).state,'complete');assert.equal(sends,1);
 assert.equal((await postOpsDiscordMessage(a,deps)).replayed,true);assert.equal(sends,1);
 await assert.rejects(postOpsDiscordMessage({...a,content:'Different'},deps),/different operation/);
 mode='timeout';const uncertain={...a,requestId:randomUUID()};await assert.rejects(postOpsDiscordMessage(uncertain,deps),/uncertain/);assert.equal((await postOpsDiscordMessage(uncertain,deps)).state,'uncertain');assert.equal(sends,2);
 mode='rate';const rate=await postOpsDiscordMessage({...a,requestId:randomUUID()},deps);assert.equal(rate.state,'rejected');assert.equal(rate.retryAfterSeconds,2);assert.equal(sends,3);
});


test('any server message channel/thread accepts multipart files with compact audit identity',async()=>{
 const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof postOpsDiscordMessage>[1]>["db"];
 const target='1550000000000000011',guild='1550000000000000012';let sends=0,type=11;
 const bytes=Buffer.from('GIF89a-example');
 const a={guildId:guild,channelId:target,attachments:[{filename:'animation.gif',contentType:'image/gif',dataBase64:bytes.toString('base64'),description:'Animated update'}],requestId:randomUUID(),reason:'Requested file',dryRun:false};
 const fetcher:typeof fetch=async(url,init)=>{
  if(init?.method!=='POST')return Response.json({id:target,guild_id:guild,type,name:'thread'});
  sends++;assert.equal(String(url),`https://discord.com/api/v10/channels/${target}/messages`);
  assert.ok(init.body instanceof FormData);assert.equal(new Headers(init.headers).has('content-type'),false);
  const payload=JSON.parse(String(init.body.get('payload_json')));assert.deepEqual(payload.allowed_mentions,{parse:[],replied_user:false});assert.equal(payload.attachments[0].filename,'animation.gif');
  const file=init.body.get('files[0]') as File;assert.equal(file.name,'animation.gif');assert.equal(file.type,'image/gif');assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
  return Response.json({id:'1550000000000000013',channel_id:target,attachments:[{id:'1550000000000000014',filename:'animation.gif',size:bytes.length,url:'https://cdn.discordapp.com/example.gif'}]});
 };
 const deps={db,fetcher,token:'test-token'};
 const preview=await postOpsDiscordMessage({...a,dryRun:true},deps);assert.ok("guildId" in preview);assert.equal(preview.guildId,guild);assert.equal(sends,0);assert.equal(JSON.stringify(preview).includes(a.attachments[0].dataBase64),false);
 const sent=await postOpsDiscordMessage(a,deps);assert.equal(sent.state,'complete');assert.equal(sends,1);
 assert.equal((await postOpsDiscordMessage(a,deps)).replayed,true);assert.equal(sends,1);
 await assert.rejects(postOpsDiscordMessage({...a,attachments:[{...a.attachments[0],dataBase64:Buffer.from('different bytes').toString('base64')}]},deps),/different operation/);
 const audit=await pg.query('select metadata from admin_activity_log where id=$1',[a.requestId]);assert.equal(JSON.stringify(audit.rows).includes('dataBase64'),false);assert.ok(JSON.stringify(audit.rows).includes('sha256'));
 await assert.rejects(postOpsDiscordMessage({...a,guildId:dest.guildId,dryRun:true},deps),/requested server/);
 type=15;await assert.rejects(postOpsDiscordMessage({...a,dryRun:true},deps),/existing post\/thread/);
 assert.equal(sends,1);
});

test('file validation rejects invalid bytes, unsafe filenames, empty posts and over-limit uploads before network calls',async()=>{
 const deps={db:drizzle(pg) as unknown as NonNullable<Parameters<typeof postOpsDiscordMessage>[1]>["db"],token:'test',fetcher:(async()=>{throw Error('unexpected network')}) as typeof fetch};
 const a={channelId:dest.channelId,requestId:randomUUID(),reason:'validation'};
 for(const attachment of [{filename:'../bad.gif',dataBase64:'aGk='},{filename:'a.gif',dataBase64:'not base64'},{filename:'a.gif',dataBase64:Buffer.alloc(3*1024*1024+1).toString('base64')}]) await assert.rejects(postOpsDiscordMessage({...a,attachments:[attachment]},deps));
 await assert.rejects(postOpsDiscordMessage(a,deps),/message text or/);
 await assert.rejects(postOpsDiscordMessage({...a,attachments:[{filename:'a.txt',dataBase64:'aGl='}]},deps),/canonical/);
});


test('maximum-size base64 payload validates and aggregate overflow is rejected',()=>{
 const base={requestId:randomUUID(),reason:'boundary'};
 const file={filename:'image.png',contentType:'image/png',dataBase64:Buffer.alloc(3*1024*1024).toString('base64')};
 assert.equal(discordPostMessageInput.safeParse({...base,attachments:[file]}).success,true);
 assert.equal(discordPostMessageInput.safeParse({...base,attachments:[file,{filename:'extra.txt',dataBase64:'aGk='}]}).success,false);
});


test('opt-in user pings use an explicit allowlist for JSON and multipart, with access checks and replay protection',async()=>{
 const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof postOpsDiscordMessage>[1]>["db"];
 const user='1550000000000000020',otherUser='1550000000000000021',parent='1550000000000000022';
 let type=0,joined=true,visible=true,lookupFails=false,sends=0;
 const allowedPayloads:unknown[]=[];
 const fetcher:typeof fetch=async(raw,init)=>{
  const path=new URL(String(raw)).pathname;
  if(init?.method==='POST'){
   sends++;const body=init.body instanceof FormData?JSON.parse(String(init.body.get('payload_json'))):JSON.parse(String(init?.body));allowedPayloads.push(body.allowed_mentions);
   return Response.json({id:'1550000000000000023',channel_id:dest.channelId});
  }
  if(path.endsWith(`/channels/${dest.channelId}`))return Response.json({id:dest.channelId,guild_id:dest.guildId,type,name:'target',parent_id:parent,permission_overwrites:visible?[]:[{id:dest.guildId,type:0,allow:'0',deny:'1024'}]});
  if(path.endsWith(`/channels/${parent}`))return Response.json({id:parent,guild_id:dest.guildId,type:0,name:'parent',permission_overwrites:visible?[]:[{id:dest.guildId,type:0,allow:'0',deny:'1024'}]});
  if(path.endsWith(`/guilds/${dest.guildId}`))return Response.json({id:dest.guildId,owner_id:'1550000000000000099'});
  if(path.endsWith('/roles'))return Response.json([{id:dest.guildId,permissions:'1024'}]);
  if(path.includes('/thread-members'))return Response.json(joined?[{user_id:user}]:[]);
  if(path.includes('/members/'))return lookupFails?Response.json({code:50013},{status:403}):Response.json({user:{id:user,username:'user'},roles:[]});
  throw Error('unexpected read');
 };
 const deps={db,fetcher,token:'test'};
 const a={channelId:dest.channelId,content:`<@${user}> <@${otherUser}> @everyone`,allowedUserMentions:[user],requestId:randomUUID(),reason:'Requested user ping',dryRun:false};
 const preview=await postOpsDiscordMessage({...a,dryRun:true},deps);assert.ok('mentionsDisabled' in preview);assert.equal(preview.mentionsDisabled,false);assert.equal(sends,0);
 const sent=await postOpsDiscordMessage(a,deps);assert.equal(sent.state,'complete');assert.deepEqual(allowedPayloads[0],{parse:[],replied_user:false,users:[user]});
 await postOpsDiscordMessage(a,deps);assert.equal(sends,1);
 await assert.rejects(postOpsDiscordMessage({...a,allowedUserMentions:[]},deps),/different operation/);
 await postOpsDiscordMessage({...a,requestId:randomUUID(),attachments:[{filename:'update.txt',dataBase64:'aGk='}]},deps);assert.deepEqual(allowedPayloads[1],allowedPayloads[0]);
 visible=false;await assert.rejects(postOpsDiscordMessage({...a,requestId:randomUUID()},deps),/User ping blocked/);assert.equal(sends,2);
 visible=true;lookupFails=true;await assert.rejects(postOpsDiscordMessage({...a,requestId:randomUUID()},deps),/User ping blocked/);lookupFails=false;
 type=12;joined=false;const threadPost={...a,content:`<@${user}>`,requestId:randomUUID()};await assert.rejects(postOpsDiscordMessage(threadPost,deps),/Thread mention blocked/);assert.equal(sends,2);
 joined=true;assert.equal((await postOpsDiscordMessage(threadPost,deps)).state,'complete');assert.equal(sends,3);
});
test('ping allowlists reject users absent from content, duplicates, and role mention syntax',()=>{
 const user='1550000000000000020',a={requestId:randomUUID(),reason:'validation',allowedUserMentions:[user]};
 for(const content of ['hello',`<@&${user}>`])assert.equal(discordPostMessageInput.safeParse({...a,content}).success,false);
 assert.equal(discordPostMessageInput.safeParse({...a,content:`<@${user}>`,allowedUserMentions:[user,user]}).success,false);
 assert.equal(discordPostMessageInput.safeParse({...a,content:`<@!${user}>`}).success,true);
});


test('native replies preserve references in JSON/files, guard author pings and reject missing targets',async()=>{
 const db=drizzle(pg) as unknown as NonNullable<Parameters<typeof postOpsDiscordMessage>[1]>["db"];
 const target='1550000000000000040',user='1550000000000000041',parent='1550000000000000042';
 let mode='ok',type=0,joined=true,sends=0;
 const bodies:Array<Record<string,unknown>>=[];
 const fetcher:typeof fetch=async(raw,init)=>{
  const path=new URL(String(raw)).pathname;
  if(init?.method==='POST'){
   sends++;const body=init.body instanceof FormData?JSON.parse(String(init.body.get('payload_json'))):JSON.parse(String(init.body));bodies.push(body);
   if(mode==='vanished')return Response.json({code:10008},{status:404});
   return Response.json({id:'1550000000000000043',channel_id:dest.channelId});
  }
  if(path.endsWith(`/messages/${target}`))return mode==='missing'?Response.json({}, {status:404}):Response.json({id:target,channel_id:mode==='wrong'?parent:dest.channelId,author:{id:user}});
  if(path.endsWith(`/channels/${dest.channelId}`))return Response.json({id:dest.channelId,guild_id:dest.guildId,type,parent_id:parent,permission_overwrites:[]});
  if(path.endsWith(`/channels/${parent}`))return Response.json({id:parent,guild_id:dest.guildId,type:0,permission_overwrites:[]});
  if(path.endsWith(`/guilds/${dest.guildId}`))return Response.json({id:dest.guildId,owner_id:parent});
  if(path.endsWith('/roles'))return Response.json([{id:dest.guildId,permissions:'1024'}]);
  if(path.includes('/thread-members'))return Response.json(joined?[{user_id:user}]:[]);
  if(path.includes('/members/'))return mode==='unknown'?Response.json({}, {status:403}):Response.json({user:{id:user},roles:[]});
  throw Error('unexpected read');
 };
 const deps={db,fetcher,token:'test'};
 const a={channelId:dest.channelId,content:'Reply text',replyToMessageId:target,requestId:randomUUID(),reason:'Requested reply',dryRun:false};
 const preview=await postOpsDiscordMessage({...a,dryRun:true},deps);assert.ok('replyToMessageId' in preview);assert.equal(preview.replyToMessageId,target);assert.equal(preview.mentionsDisabled,true);assert.equal(sends,0);
 await postOpsDiscordMessage(a,deps);
 assert.deepEqual(bodies[0].message_reference,{type:0,message_id:target,channel_id:dest.channelId,guild_id:dest.guildId,fail_if_not_exists:true});
 assert.deepEqual(bodies[0].allowed_mentions,{parse:[],replied_user:false});
 await postOpsDiscordMessage(a,deps);assert.equal(sends,1);
 await assert.rejects(postOpsDiscordMessage({...a,pingReplyAuthor:true},deps),/different operation/);
 await assert.rejects(postOpsDiscordMessage({...a,replyToMessageId:parent},deps),/different operation/);
 await postOpsDiscordMessage({...a,requestId:randomUUID(),pingReplyAuthor:true,attachments:[{filename:'reply.gif',dataBase64:'aGk='}]},deps);
 assert.deepEqual(bodies[1].message_reference,bodies[0].message_reference);assert.deepEqual(bodies[1].allowed_mentions,{parse:[],replied_user:true});
 for(mode of ['missing','wrong','unknown'])await assert.rejects(postOpsDiscordMessage({...a,requestId:randomUUID(),pingReplyAuthor:true},deps));
 assert.equal(sends,2);mode='ok';type=12;joined=false;
 await assert.rejects(postOpsDiscordMessage({...a,requestId:randomUUID(),pingReplyAuthor:true},deps),/Reply author ping blocked/);assert.equal(sends,2);
 await postOpsDiscordMessage({...a,requestId:randomUUID()},deps);assert.equal(sends,3);
 joined=true;await postOpsDiscordMessage({...a,requestId:randomUUID(),pingReplyAuthor:true},deps);assert.equal(sends,4);
 mode='vanished';const missingDuringSend={...a,requestId:randomUUID()};assert.equal((await postOpsDiscordMessage(missingDuringSend,deps)).state,'rejected');await postOpsDiscordMessage(missingDuringSend,deps);assert.equal(sends,5);
 assert.equal(discordPostMessageInput.safeParse({content:'Hi',requestId:randomUUID(),reason:'validation',pingReplyAuthor:true}).success,false);
});

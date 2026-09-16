import assert from "node:assert/strict";
import {test} from "node:test";
import {renameThread} from "./application-bot";

test("staff rename persists confirmed Discord state and reports partial failure without retry",async()=>{
 const thread={id:"1458395028568277023",guild_id:"1456519652279586992",parent_id:"1458395028568277022",type:12,name:"🔵-alex-builder"};
 let requests=0,saves=0;
 const options={token:"staff-bot",fetcher:(async()=>{requests++;return Response.json(thread);}) as typeof fetch};
 await renameThread(thread.id,thread.name,options,async value=>{saves++;assert.deepEqual(value,thread);});
 assert.equal(saves,1);assert.equal(requests,1);
 await assert.rejects(renameThread(thread.id,thread.name,options,async()=>{throw Error("database unavailable");}),/was renamed, but the applicant database update failed/);
 assert.equal(requests,2);
 await assert.rejects(renameThread(thread.id,"different-name",options,async()=>{saves++;}),/could not be verified/);assert.equal(saves,1);
 await assert.rejects(renameThread(thread.id,thread.name,{token:"staff",fetcher:(async()=>Response.json({}, {status:403})) as typeof fetch},async()=>{saves++;}));assert.equal(saves,1);
});

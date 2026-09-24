import assert from "node:assert/strict";
import {test} from "node:test";
import {callOpsBackend} from "../src/ops-backend";
test("preview transport retries are bounded and failures remain actionable MCP results",async()=>{
 const saved=globalThis.fetch;let calls=0;let mode="recover";
 globalThis.fetch=async(_url,init)=>{
  calls++;assert.equal(init?.redirect,"manual");
  if(mode==="network")throw Error("private connection detail");
  if(mode==="missing")return Response.json({error:"Discord message lookup returned HTTP 404; no mutation attempted."},{status:404});
  if(mode==="denied")return Response.json({error:"Only messages authored directly by the selected bot can be edited or deleted."},{status:403});
  if(mode==="rate")return Response.json({error:"Discord rate limited the lookup; wait before retrying."},{status:429});
  if(mode==="html"||calls===1)return new Response("<html>private gateway details</html>",{status:502});
  return Response.json({data:{dryRun:true,expectedVersion:"version"}});
 };
 try{
  let result=await callOpsBackend("discord_delete_message",{dryRun:true,requestId:"test-id"},"test");assert.equal(calls,2);assert.ok("structuredContent" in result);
  for(mode of ["missing","denied","rate"]){calls=0;result=await callOpsBackend("discord_delete_message",{},"test");assert.equal(calls,1);assert.equal(result.isError,true);assert.match(result.content[0].text,/Discord|selected bot/);}
  for(mode of ["html","network"]){calls=0;result=await callOpsBackend("discord_edit_message",{dryRun:true},"test");assert.equal(calls,2);assert.equal(result.isError,true);assert.doesNotMatch(result.content[0].text,/private|<html>/);assert.match(result.content[0].text,/no edit or deletion was attempted/);}
  for(const operation of ["discord_delete_message","discord_edit_message","discord_post_message"]){calls=0;mode="network";result=await callOpsBackend(operation,{dryRun:false,requestId:"original"},"test");assert.equal(calls,1);assert.equal(result.isError,true);assert.match(result.content[0].text,/original|action_status/);}
 }finally{globalThis.fetch=saved;}
});

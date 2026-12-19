import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "./route";

test("operations endpoint rejects missing credentials and read credentials on writes", async () => {
  const oldRead = process.env.MCP_OPS_READ_SECRET, oldWrite = process.env.MCP_OPS_WRITE_SECRET;
  process.env.MCP_OPS_READ_SECRET = "read-test"; process.env.MCP_OPS_WRITE_SECRET = "write-test";
  try {
    const request = (token?: string, body = '{"operation":"project_update","input":{}}') => new Request("https://example.test/api/mcp/ops", { method: "POST", headers: token ? { authorization: `Bearer ${token}` } : {}, body });
    assert.equal((await POST(request())).status, 401);
    assert.equal((await POST(request("read-test"))).status, 403);
    for (const operation of ["discord_set_message_pin","discord_change_member_role","roblox_api_request","discord_update_thread","forestly_review_applicant","forestly_add_applicant_note","payment_write", "group_role_change", "discord_add_reaction", "discord_post_message", "discord_create_thread", "discord_edit_message", "discord_delete_message"]) {
      assert.equal((await POST(request("read-test", JSON.stringify({ operation, input: {} })))).status, 403);
      assert.equal((await POST(request("write-test", JSON.stringify({ operation, input: {} })))).status, 400);
    }
    assert.equal((await POST(request("write-test"))).status, 400);
    assert.equal((await POST(request("read-test", "null"))).status, 400);
    const largeInput = { content: "a".repeat(40000) };
    assert.equal((await POST(request("write-test", JSON.stringify({operation:"discord_post_message",input:largeInput})))).status, 400, "file-sized requests reach Discord payload validation");
    assert.equal((await POST(request("write-test", JSON.stringify({operation:"project_update",input:largeInput})))).status, 413);
    assert.equal((await POST(request("read-test", JSON.stringify({operation:"discord_post_message",input:largeInput})))).status, 413);
    assert.equal((await POST(request("write-test", JSON.stringify({operation:"discord_post_message",input:{content:"a".repeat(4_300_001)}})))).status, 413);
  } finally {
    if (oldRead === undefined) delete process.env.MCP_OPS_READ_SECRET; else process.env.MCP_OPS_READ_SECRET = oldRead;
    if (oldWrite === undefined) delete process.env.MCP_OPS_WRITE_SECRET; else process.env.MCP_OPS_WRITE_SECRET = oldWrite;
  }
});


test("delete preview reports missing messages and ownership failures without generic 502",async()=>{
 const keys=["MCP_OPS_WRITE_SECRET","DISCORD_BOT_TOKEN","DATABASE_URL"] as const;
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));const originalFetch=globalThis.fetch;
 const channel="100000000000000003",message="100000000000000004",bot="100000000000000001";let mode="missing";
 process.env.MCP_OPS_WRITE_SECRET="write-test";process.env.DISCORD_BOT_TOKEN="test";process.env.DATABASE_URL="postgresql://test:test@localhost/test";
 globalThis.fetch=async(url,init)=>{
  assert.ok(!init?.method,"previews only read Discord");
  if(String(url).endsWith("/users/@me"))return Response.json({id:bot});
  if(String(url).endsWith(`/channels/${channel}`))return Response.json({id:channel,guild_id:"100000000000000002",type:0});
  if(mode==="missing")return Response.json({},{status:404});
  return Response.json({id:message,channel_id:channel,author:{id:"100000000000000009"},type:0});
 };
 try{
  const request=()=>new Request("https://example.test/api/mcp/ops",{method:"POST",headers:{authorization:"Bearer write-test"},body:JSON.stringify({operation:"discord_delete_message",input:{channelId:channel,messageId:message,requestId:"5c2ffa1a-fc98-4ffb-aa5f-afe3d2433158",reason:"test preview",dryRun:true}})});
  let result=await POST(request());assert.equal(result.status,404);assert.match((await result.json()).error,/message lookup/);
  mode="other-author";result=await POST(request());assert.equal(result.status,403);assert.match((await result.json()).error,/selected bot/);
 }finally{globalThis.fetch=originalFetch;for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}}
});

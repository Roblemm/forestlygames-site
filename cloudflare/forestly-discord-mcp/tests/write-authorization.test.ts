import assert from "node:assert/strict";
import { test } from "node:test";
import { writeScopeChallenge } from "../src/write-authorization";
test("write calls challenge for their specific scope without consuming the MCP request", async () => {
  const request = new Request("https://example.test/mcp", { method: "POST", body: JSON.stringify({ method: "tools/call", params: { name: "forestly_write_payment" } }) });
  const response = await writeScopeChallenge(request, { userId: "forestly-owner", scopes: ["mcp:read", "mcp:write"] });
  assert.equal(response?.status, 200);
  const body = await response!.json() as any;
  assert.equal(body.result.isError, true);
  assert.match(body.result._meta["mcp/www_authenticate"][0], /mcp:finance:write/);
  assert.equal(request.bodyUsed, false);
  assert.equal(await writeScopeChallenge(request, { userId: "forestly-owner", scopes: ["mcp:finance:write"] }), null);
  const denied = await (await writeScopeChallenge(request, { userId: "another-user", scopes: ["mcp:finance:write"] }))!.json() as any;
  assert.equal(denied.result.isError, true);
  assert.equal(denied.result._meta, undefined);
});

test("Discord messages require their own owner scope", async () => {
  const request = new Request("https://example.test/mcp", { method: "POST", body: JSON.stringify({id:1,method:"tools/call",params:{name:"discord_post_message"}}) });
  const response = await writeScopeChallenge(request,{userId:"forestly-owner",scopes:["mcp:read","mcp:write","mcp:finance:write","mcp:roblox:write"]});
  assert.match(JSON.stringify(await response!.json()),/mcp:discord:write/);
  assert.equal(await writeScopeChallenge(request,{userId:"forestly-owner",scopes:["mcp:discord:write"]}),null);
  assert.notEqual(await writeScopeChallenge(request,{userId:"another-user",scopes:["mcp:discord:write"]}),null);
});

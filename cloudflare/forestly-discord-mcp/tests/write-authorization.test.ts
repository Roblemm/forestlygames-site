import assert from "node:assert/strict";
import { test } from "node:test";
import { writeScopeChallenge } from "../src/write-authorization";
test("write calls challenge for their specific scope without consuming the MCP request", async () => {
  const request = new Request("https://example.test/mcp", { method: "POST", body: JSON.stringify({ method: "tools/call", params: { name: "forestly_write_payment" } }) });
  const response = await writeScopeChallenge(request, { userId: "forestly-owner", scopes: ["mcp:read", "mcp:write"] });
  assert.equal(response?.status, 403);
  assert.match(response!.headers.get("www-authenticate")!, /scope="mcp:finance:write"/);
  assert.equal(request.bodyUsed, false);
  assert.equal(await writeScopeChallenge(request, { userId: "forestly-owner", scopes: ["mcp:finance:write"] }), null);
  assert.equal((await writeScopeChallenge(request, { userId: "another-user", scopes: ["mcp:finance:write"] }))?.status, 403);
});

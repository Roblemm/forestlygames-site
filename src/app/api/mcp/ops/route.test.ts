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
    for (const operation of ["payment_write", "group_role_change", "discord_post_message", "discord_create_thread", "discord_edit_message", "discord_delete_message"]) {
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

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { fileURLToPath } from 'node:url';

test('Workers runtime bridges MCP reads and rejects backend redirects without forwarding credentials', async () => {
  const bundle = await build({ stdin: { contents: `
    import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
    import { registerOpsTools } from './src/ops-tools';
    export default { fetch(request, env) {
      return createMcpHandler(() => {
        const server = new McpServer({name:'runtime-test',version:'1'});
        registerOpsTools(server,env,{userId:'forestly-owner',scopes:['mcp:read']});
        return server;
      },{legacy:'stateless',responseMode:'auto'}).fetch(request);
    }};
  `, resolveDir: fileURLToPath(new URL('../', import.meta.url)), loader: 'ts' }, bundle: true, write: false, platform: 'browser', format: 'esm', target: 'es2022' });
  let redirect = false, calls = 0;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-09-09',
    bindings: { MCP_OPS_READ_SECRET: 'test-read-secret' },
    outboundService: async request => {
      calls++;
      assert.equal(request.url, 'https://www.forestlygames.com/api/mcp/ops');
      assert.equal(request.headers.get('authorization'), 'Bearer test-read-secret');
      return redirect ? new Response(null,{status:302,headers:{location:'https://unexpected.test/'}}) : Response.json({data:{rows:[{amount:'10.00',currency:'USD'}]}});
    },
  }));
  const call = async () => {
    const r = await mf.dispatchFetch('http://localhost/mcp', { method:'POST', headers:{'content-type':'application/json',accept:'application/json, text/event-stream','mcp-protocol-version':'2025-03-26'}, body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'forestly_get_expenses',arguments:{start:'2026-08-01',end:'2026-09-01'}}}) });
    const text = await r.text();
    return JSON.parse(text.includes('data:') ? text.split('\n').find(line=>line.startsWith('data:')).slice(5) : text);
  };
  try {
    const ok = await call();
    assert.ok(!ok.result.isError,JSON.stringify(ok));
    assert.equal(ok.result.structuredContent.data.rows[0].amount,'10.00');
    redirect = true;
    const blocked = await call();
    assert.equal(blocked.result.isError,true);
    assert.match(blocked.result.content[0].text,/redirected/);
    assert.equal(calls,2);
  } finally { await mf.dispose(); }
});

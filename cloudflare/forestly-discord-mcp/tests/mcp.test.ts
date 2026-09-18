import assert from "node:assert/strict";
import { test, after } from "node:test";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { neonConfig } from "@neondatabase/serverless";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

import { hooks } from "./runtime";
const { createForestlyServer } = await import("../src/index");
const queries: Array<{ query: string; params: unknown[] }> = [];
const oldFetch = neonConfig.fetchFunction;
neonConfig.fetchFunction = async (_url: unknown, init?: RequestInit) => {
  queries.push(JSON.parse(String(init?.body)));
  return Response.json({ fields: [], rows: [], rowCount: 0 });
};
after(() => { hooks.deregister(); neonConfig.fetchFunction = oldFetch; });
const guild = "000000000000000000", other = "1456519652279586992";
const env = { DATABASE_URL: "postgresql://test:test@localhost/test", DISCORD_GUILD_ID: guild, DISCORD_ARCHIVE_GUILD_IDS: `${guild},${other}` };
const handler = createMcpHandler(() => createForestlyServer(env as Parameters<typeof createForestlyServer>[0]), { legacy: "stateless", responseMode: "auto" });
async function rpc(method: string, params: unknown = {}) {
  const response = await handler.fetch(new Request("https://example.test/mcp", {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-03-26" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }));
  const body = await response.text();
  assert.equal(response.status, 200, body);
  return JSON.parse(body.startsWith("event:") ? body.split("data: ")[1].trim() : body);
}

test("existing tool names and omitted-guild inputs remain compatible", async () => {
  const list = await rpc("tools/list");
  const names = list.result.tools.map((tool: { name: string }) => tool.name);
  for (const name of ["discord_archive_list_channels", "discord_archive_search", "discord_archive_timeline", "discord_archive_sync_status", "discord_archive_list_guilds", "roblox_list_experiences", "roblox_get_experience"]) assert.ok(names.includes(name));
  for (const [name, args] of [
    ["discord_archive_list_channels", {}], ["discord_archive_search", { query: "release" }],
    ["discord_archive_timeline", { start: "2026-09-01T00:00:00Z" }], ["discord_archive_sync_status", {}],
  ] as const) {
    queries.length = 0;
    const result = await rpc("tools/call", { name, arguments: args });
    assert.ok(!result.result.isError, JSON.stringify(result));
    assert.ok(queries.some((q) => q.params.includes(guild)));
    assert.ok(!queries.some((q) => q.params.includes(other)));
  }
});
test("unapproved guild is rejected before any database query", async () => {
  queries.length = 0;
  const result = await rpc("tools/call", { name: "discord_archive_search", arguments: { query: "payment", guildId: "123456789012345678" } });
  assert.equal(result.result.isError, true);
  assert.equal(queries.length, 0);
});
test("explicit approved guild is applied to the query", async () => {
  queries.length = 0;
  const result = await rpc("tools/call", { name: "discord_archive_list_channels", arguments: { guildId: other } });
  assert.ok(!result.result.isError);
  assert.ok(queries[0].params.includes(other));
});

test("live read-only Roblox tool returns real watchlist experience through MCP", { skip: process.env.FORESTLY_LIVE_ROBLOX_TEST !== "true" }, async () => {
  const result = await rpc("tools/call", { name: "roblox_get_experience", arguments: { universeId: "9848348280" } });
  assert.ok(!result.result.isError, JSON.stringify(result));
  const data = result.result.structuredContent.data;
  assert.equal(data.universeId, "9848348280");
  assert.equal(typeof data.visits, "number");
  console.log(JSON.stringify({ universeId: data.universeId, name: data.name, visits: data.visits, currentPlayers: data.currentPlayers, observedAt: data.observedAt }));
});

test("old OAuth grants cannot use project writes or reach the backend", async () => {
  const old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("Unexpected backend call"); };
  try {
    const response = await rpc("tools/call", { name: "forestly_update_project_state", arguments: {
      projectId: "00000000-0000-4000-8000-000000000001", requestId: "00000000-0000-4000-8000-000000000002", expectedUpdatedAt: "2026-09-01T00:00:00Z", reason: "Requested by owner", patch: { lastUpdate: "Reviewed" },
    } });
    assert.equal(response.result.isError, true);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = old; }
});

test("explicit owner write scope uses only the fixed authenticated operations endpoint", async () => {
  const old = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(String(url), "https://www.forestlygames.com/api/mcp/ops");
    assert.equal(init?.redirect, "manual");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer write-test");
    assert.equal(JSON.parse(String(init?.body)).operation, "project_update");
    return Response.json({ data: { replayed: false } });
  };
  try {
    const writeHandler = createMcpHandler(() => createForestlyServer({ ...env, MCP_OPS_WRITE_SECRET: "write-test" } as Parameters<typeof createForestlyServer>[0], { userId: "forestly-owner", scopes: ["mcp:read", "mcp:write"] }), { legacy: "stateless", responseMode: "auto" });
    const response = await writeHandler.fetch(new Request("https://example.test/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-03-26" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "forestly_update_project_state", arguments: { projectId: "00000000-0000-4000-8000-000000000001", requestId: "00000000-0000-4000-8000-000000000002", expectedUpdatedAt: "2026-09-01T00:00:00Z", reason: "Requested by owner", patch: { lastUpdate: "Reviewed" } } } }) }));
    assert.equal(response.status, 200);
    assert.equal(calls, 1);
  } finally { globalThis.fetch = old; }
});

test("project write grants cannot silently gain finance or Roblox writes", async () => {
  const saved = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ data: {} }); };
  const entries = [
    {name:"discord_set_message_pin",scope:"mcp:discord:write",arguments:{channelId:"100000000000000001",messageId:"100000000000000002",pinned:true,requestId:"00000000-0000-4000-8000-000000000004",reason:"Owner requested pin"}},
    {name:"discord_change_member_role",scope:"mcp:discord:write",arguments:{guildId:guild,userId:"100000000000000001",roleId:"100000000000000002",action:"add",requestId:"00000000-0000-4000-8000-000000000004",reason:"Owner requested assignment"}},
    { name:"roblox_api_request",scope:"mcp:roblox:write",arguments:{method:"GET",path:"/cloud/v2/universes/9560207033",reason:"Inspect requested universe",dryRun:false} },
    { name: "forestly_write_payment", scope: "mcp:finance:write", arguments: { kind: "create", paymentId: "00000000-0000-4000-8000-000000000001", projectId: "00000000-0000-4000-8000-000000000002", commitmentId: "00000000-0000-4000-8000-000000000003", requestId: "00000000-0000-4000-8000-000000000004", reason: "Owner requested record", currency: "USD", expectedRemaining: "50.00", values: { amount: "10.00", paidAt: "2026-09-01T00:00:00Z", status: "Recorded", method: null, reference: null, notes: null } } },
    { name: "roblox_change_group_role", scope: "mcp:roblox:write", arguments: { groupId: "7027091", userId: "123", roleId: "2", action: "assign", expectedRoles: [], requestId: "00000000-0000-4000-8000-000000000004", reason: "Owner requested role", dryRun: true } },
  ];
  try {
    for (const entry of entries) for (const granted of [false, true]) {
      calls = 0;
      const handler = createMcpHandler(() => createForestlyServer({ ...env, MCP_OPS_WRITE_SECRET: "write-test" } as Parameters<typeof createForestlyServer>[0], { userId: "forestly-owner", scopes: ["mcp:read", "mcp:write", ...(granted ? [entry.scope] : [])] }), { legacy: "stateless", responseMode: "auto" });
      await handler.fetch(new Request("https://example.test/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-03-26" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: entry.name, arguments: entry.arguments } }) }));
      assert.equal(calls, granted ? 1 : 0);
    }
  } finally { globalThis.fetch = saved; }
});

test("SQL pagination retrieves every matching message once, including equal and microsecond timestamps", async () => {
  const pg = new PGlite();
  const saved = neonConfig.fetchFunction;
  try {
    await pg.exec(readFileSync("drizzle/0021_discord_message_archive.sql", "utf8"));
    await pg.exec(readFileSync("drizzle/0024_discord_video_summaries.sql", "utf8"));
    await pg.exec(`create table discord_channels(id text primary key,name text,parent_name text);
      insert into discord_archived_messages(id,guild_id,channel_id,author_discord_user_id,content,created_at,first_archived_at)
      select (100000000000000000::bigint+i)::text,'${guild}','channel','author','project evidence',
      '2026-09-01'::timestamptz + (i/3)*interval '1 microsecond','2026-01-01' from generate_series(1,1201) i;
      insert into discord_archived_messages(id,guild_id,channel_id,author_discord_user_id,content,created_at,first_archived_at)
      values ('200000000000000000','${other}','channel','author','project evidence','2026-09-01','2026-01-01');`);
    neonConfig.fetchFunction = async (_url: unknown, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body));
      const result = await pg.query(request.query, request.params);
      return Response.json({ fields: result.fields, rows: result.rows.map((row) => result.fields.map((field) => {
        const value = (row as Record<string, unknown>)[field.name];
        if (value == null) return null;
        if (field.dataTypeID === 3802) return JSON.stringify(value);
        return value instanceof Date ? value.toISOString() : String(value);
      })), rowCount: result.rows.length });
    };
    for (const name of ["discord_archive_timeline", "discord_archive_search"]) {
      const base = name.endsWith("timeline") ? { start: "2026-09-01T00:00:00Z", end: "2026-09-02T00:00:00Z", limit: 500 } : { query: "project", limit: 200 };
      const ids: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const response = await rpc("tools/call", { name, arguments: { ...base, ...(cursor ? { cursor } : {}) } });
        assert.ok(!response.result.isError, JSON.stringify(response));
        const page = response.result.structuredContent.data;
        ids.push(...page.messages.map((message: { id: string }) => message.id));
        assert.equal(page.hasMore, page.nextCursor !== null);
        cursor = page.nextCursor;
        if (++pages > 10) assert.fail("Pagination failed to terminate");
      } while (cursor);
      assert.equal(ids.length, 1201);
      assert.equal(new Set(ids).size, 1201);
      assert.ok(!ids.includes("200000000000000000"));
    }
    await pg.exec(`UPDATE discord_archived_messages SET attachment_summaries='[{"attachmentId":"video","description":"A collision bug near a purple doorway"}]'::jsonb WHERE id='100000000000000001'`);
    const summaryOnly = await rpc("tools/call", { name: "discord_archive_search", arguments: { query: "purple doorway" } });
    assert.equal(summaryOnly.result.structuredContent.data.messages.length, 1);
    assert.match(summaryOnly.result.structuredContent.data.messages[0].attachmentSummaries[0].description, /collision/);
    const first = await rpc("tools/call", { name: "discord_archive_search", arguments: { query: "project", limit: 50 } });
    const cursor = first.result.structuredContent.data.nextCursor;
    const wrong = await rpc("tools/call", { name: "discord_archive_search", arguments: { query: "payment", cursor } });
    assert.equal(wrong.result.isError, true);
  } finally { neonConfig.fetchFunction = saved; await pg.close(); }
});

test("OAuth descriptors and permission request expose a non-mutating upgrade path", async () => {
  const list = (await rpc("tools/list")).result.tools;
  for (const [name, scope] of Object.entries({forestly_update_project_state: 'mcp:write', forestly_write_payment: 'mcp:finance:write', roblox_change_group_role: 'mcp:roblox:write'})) {
    assert.deepEqual(list.find((t: any) => t.name === name)._meta.securitySchemes, [{type: 'oauth2', scopes: [scope]}]);
  }
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw Error('Permission request must not reach backend'); };
  try {
    for (const scopes of [['mcp:read'], ['mcp:read', 'mcp:write', 'mcp:finance:write', 'mcp:roblox:write', 'mcp:discord:write']]) {
      const h = createMcpHandler(() => createForestlyServer(env as any, {userId:'forestly-owner',scopes}), {legacy:'stateless',responseMode:'auto'});
      const r = await h.fetch(new Request('https://example.test/mcp', {method:'POST', headers:{'content-type':'application/json',accept:'application/json, text/event-stream','mcp-protocol-version':'2025-03-26'},body:JSON.stringify({jsonrpc:'2.0',id:12,method:'tools/call',params:{name:'forestly_request_write_access',arguments:{}}})}));
      const text = await r.text(); const result = JSON.parse(text.startsWith('event:') ? text.split('data: ')[1].trim() : text).result;
      if (scopes.length === 1) {
        assert.equal(result.isError,true);
        const challenge = result._meta['mcp/www_authenticate'][0];
        for (const scope of ['mcp:write','mcp:finance:write','mcp:roblox:write','mcp:discord:write']) assert.ok(challenge.includes(scope));
        assert.ok(challenge.includes('error_description='));
      } else assert.equal(result.structuredContent.data.authorized,true);
    }
    assert.equal(calls,0);
  } finally { globalThis.fetch = original; }
});

test('expanded tools advertise finance scopes and reject unauthorized commitment edits before backend access',async()=>{
 const list=(await rpc('tools/list')).result.tools;
 for(const name of ['forestly_create_commitment','forestly_update_commitment','forestly_delete_commitment','forestly_delete_payment','forestly_write_accounts','forestly_write_resources','forestly_write_funding_sources']) {
  assert.deepEqual(list.find((t:any)=>t.name===name)._meta.securitySchemes,[{type:'oauth2',scopes:['mcp:finance:write']}]);
 }
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Unexpected backend call');};
 try{
 const result=await rpc('tools/call',{name:'forestly_update_commitment',arguments:{commitmentId:'00000000-0000-4000-8000-000000000001',projectId:'00000000-0000-4000-8000-000000000002',requestId:'00000000-0000-4000-8000-000000000003',expectedUpdatedAt:'2026-09-10T00:00:00Z',reason:'Approved increase',patch:{amount:'90'}}});
 assert.equal(result.result.isError,true);assert.equal(calls,0);
 const catalog=await rpc('tools/call',{name:'roblox_list_analytics_metrics',arguments:{metric:'UniqueUsersWithImpressions'}});
 assert.ok(catalog.result.structuredContent.data.metrics[0].dimensions.includes('AcquisitionSource'));
 }finally{globalThis.fetch=original;}
});

test("Discord post tool advertises flexible channels, attachments and separate OAuth scope", async () => {
  const list = await rpc("tools/list");
  const tool = list.result.tools.find((t: {name:string}) => t.name === "discord_post_message");
  assert.ok(tool);
  assert.equal(tool.inputSchema.properties.channelId.const, undefined);
  assert.equal(tool.inputSchema.properties.channelId.default, "1306597648144531506");
  assert.equal(tool.inputSchema.properties.attachments.maxItems, 10);
  assert.ok(tool.inputSchema.properties.attachments.items.properties.dataBase64);
  assert.deepEqual(tool._meta.securitySchemes[0].scopes,["mcp:discord:write"]);
  const denied = await rpc("tools/call",{name:"discord_post_message",arguments:{content:"No send",requestId:"00000000-0000-4000-8000-000000000001",reason:"Test"}});
  assert.equal(denied.result.isError,true);
});


test("published tool contracts expose website enums and accurate list filters", async () => {
  const list = await rpc("tools/list");
  const tools = new Map<string, { inputSchema: { properties: Record<string, { properties: Record<string, { enum: string[] }> }> } }>(list.result.tools.map((tool: { name: string; inputSchema: unknown }) => [tool.name, tool]));
  const patch = tools.get("forestly_update_project_state")!.inputSchema.properties.patch.properties;
  assert.ok(patch.status.enum.includes("Paused"));
  assert.deepEqual(patch.priority.enum, ["low", "normal", "high"]);
  for (const name of ["studios", "funding_sources", "resources", "accounts"]) {
    assert.equal(tools.get(`forestly_list_${name}`)!.inputSchema.properties.projectId, undefined);
  }
  assert.ok(tools.get("forestly_list_open_roles")!.inputSchema.properties.projectId);
  const capabilities = await rpc("tools/call", { name: "forestly_capabilities", arguments: {} });
  const data = capabilities.result.structuredContent.data;
  assert.deepEqual(data.projectStatuses, patch.status.enum);
  assert.deepEqual(data.projectPriorities, patch.priority.enum);
  assert.ok(data.projectConfigurationFields.includes("owningStudioId"));
  assert.equal(data.projectConfigurationWritesAuthorized, false);
});


test("website link guide is available through MCP and matches the checked-in reference", async () => {
  const result = await rpc("tools/call", { name: "forestly_get_website_link_reference", arguments: {} });
  assert.ok(!result.result.isError, JSON.stringify(result));
  const data = result.result.structuredContent.data;
  assert.equal(data.origin, "https://www.forestlygames.com");
  assert.equal(data.guide, readFileSync("docs/forestly-website-links.md", "utf8").replace(/\r\n/g, "\n"));
  assert.ok(data.guide.includes("?project={projectId}&edit={commitmentId}"));
});


test("channel access inspection is read-only and exposes targeted and paginated inputs", async () => {
  const list = await rpc("tools/list");
  const tool = list.result.tools.find((t: {name:string}) => t.name === "discord_check_channel_access");
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.equal(tool.inputSchema.properties.userIds.maxItems, 20);
  assert.ok(tool.inputSchema.properties.after);
  assert.deepEqual(tool._meta.securitySchemes[0].scopes, ["mcp:read"]);
});


test("thread tools expose separate read and Discord write permissions", async()=>{
 const list=await rpc("tools/list");
 const create=list.result.tools.find((t:{name:string})=>t.name==="discord_create_thread");
 const read=list.result.tools.find((t:{name:string})=>t.name==="discord_list_child_threads");
 assert.deepEqual(create._meta.securitySchemes[0].scopes,["mcp:discord:write"]);
 assert.equal(create.inputSchema.properties.dryRun.default,true);
 assert.equal(read.annotations.readOnlyHint,true);
 const denied=await rpc("tools/call",{name:"discord_create_thread",arguments:{parentChannelId:"100000000000000001",name:"test",requestId:"00000000-0000-4000-8000-000000000001",reason:"test"}});
 assert.equal(denied.result.isError,true);
});


test("Discord posting advertises opt-in user pings without a blanket mention switch", async()=>{
 const list=await rpc("tools/list");
 const tool=list.result.tools.find((t:{name:string})=>t.name==="discord_post_message");
 assert.equal(tool.inputSchema.properties.allowedUserMentions.maxItems,20);
 assert.ok(!tool.inputSchema.required.includes("allowedUserMentions"));
 assert.match(tool.description,/allowedUserMentions/);
 assert.equal(tool.inputSchema.properties.replyToMessageId.type,"string");
 assert.equal(tool.inputSchema.properties.pingReplyAuthor.type,"boolean");
 assert.ok(!tool.inputSchema.required.includes("replyToMessageId"));
 assert.match(tool.description,/native Discord reply/);
});


test("message edit/delete tools require Discord write scope and advertise previews/version checks",async()=>{
 const list=await rpc("tools/list");
 for(const name of ["discord_edit_message","discord_delete_message"]){
  const tool=list.result.tools.find((t:{name:string})=>t.name===name);
  assert.deepEqual(tool._meta.securitySchemes[0].scopes,["mcp:discord:write"]);
  assert.equal(tool.annotations.destructiveHint,true);assert.equal(tool.inputSchema.properties.dryRun.default,true);assert.ok(tool.inputSchema.properties.expectedVersion);
  const denied=await rpc("tools/call",{name,arguments:{channelId:"100000000000000001",messageId:"100000000000000002",content:"test",requestId:"00000000-0000-4000-8000-000000000001",reason:"test"}});
  assert.equal(denied.result.isError,true);
 }
});


test("failed authorized delete preview returns HTTP 200 MCP isError with backend explanation",async()=>{
 const saved=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({error:"Discord message lookup returned HTTP 404; no mutation attempted."},{status:404});};
 try{
  const handler=createMcpHandler(()=>createForestlyServer({...env,MCP_OPS_WRITE_SECRET:"test"} as Parameters<typeof createForestlyServer>[0],{userId:"forestly-owner",scopes:["mcp:read","mcp:discord:write"]}),{legacy:"stateless",responseMode:"auto"});
  const response=await handler.fetch(new Request("https://example.test/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream","mcp-protocol-version":"2025-03-26"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"discord_delete_message",arguments:{channelId:"100000000000000003",messageId:"100000000000000004",requestId:"00000000-0000-4000-8000-000000000001",reason:"preview",dryRun:true}}})}));
  assert.equal(response.status,200);const text=await response.text();const result=JSON.parse(text.startsWith("event:")?text.split("data: ")[1].trim():text);
  assert.equal(result.result.isError,true);assert.match(result.result.content[0].text,/message lookup returned HTTP 404/);assert.equal(calls,1);
 }finally{globalThis.fetch=saved;}
});


test("reaction tool advertises Discord write scope, emoji input and dry run",async()=>{
 const list=await rpc("tools/list");const tool=list.result.tools.find((t:{name:string})=>t.name==="discord_add_reaction");
 assert.deepEqual(tool._meta.securitySchemes[0].scopes,["mcp:discord:write"]);assert.equal(tool.inputSchema.properties.dryRun.default,true);assert.equal(tool.inputSchema.properties.emoji.type,"string");
 const denied=await rpc("tools/call",{name:"discord_add_reaction",arguments:{channelId:"100000000000000001",messageId:"100000000000000002",emoji:"👍",requestId:"00000000-0000-4000-8000-000000000001",reason:"test"}});assert.equal(denied.result.isError,true);
});


test("cross-server/hiring tools expose accurate contracts and private notes require owner access",async()=>{
 const list=await rpc("tools/list");const tools=list.result.tools;
 for(const name of ["discord_list_messages_live","discord_list_channels_live","discord_get_channel","discord_get_message","discord_list_reaction_users","forestly_list_applicants","forestly_get_applicant","forestly_get_discord_server_guide"]){const tool=tools.find((t:{name:string})=>t.name===name);assert.ok(tool,name);assert.equal(tool.annotations.readOnlyHint,true);}
 for(const name of ["discord_update_thread","forestly_review_applicant","forestly_add_applicant_note"]){const tool=tools.find((t:{name:string})=>t.name===name);assert.deepEqual(tool._meta.securitySchemes[0].scopes,["mcp:discord:write"]);assert.equal(tool.inputSchema.properties.dryRun.default,true);}
 const denied=await rpc("tools/call",{name:"forestly_list_applicants",arguments:{}});assert.equal(denied.result.isError,true);
 const guide=await rpc("tools/call",{name:"forestly_get_discord_server_guide",arguments:{}});assert.match(guide.result.content[0].text,/1507863923087511562/);
});

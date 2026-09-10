// Opt-in, bounded read-only benchmark. Output contains aggregates, never message bodies or credentials.
import "./runtime";
import { config } from "dotenv";
import { writeFileSync } from "node:fs";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { neon, neonConfig } from "@neondatabase/serverless";
config({ path: ".env.local", quiet: true });
if (process.env.FORESTLY_BENCHMARK_READS !== "true") throw new Error("Set FORESTLY_BENCHMARK_READS=true for bounded live reads.");
const { createForestlyServer } = await import("../src/index");
const sql = neon(process.env.DATABASE_URL!);
const [inventory] = await sql`select count(*)::int as messages, min(created_at) as oldest, max(created_at) as newest, pg_database_size(current_database())::text as database_bytes from discord_archived_messages where guild_id=${process.env.DISCORD_GUILD_ID}`;
const handler = createMcpHandler(() => createForestlyServer(process.env as Parameters<typeof createForestlyServer>[0]), { legacy: "stateless", responseMode: "auto" });
let dbMs = 0, dbCalls = 0;
neonConfig.fetchFunction = async (url: RequestInfo | URL, init?: RequestInit) => {
  const started = performance.now();
  try { return await fetch(url, init); } finally { dbMs += performance.now() - started; dbCalls++; }
};
const results: Record<string, unknown>[] = [];
for (const tool of ["discord_archive_timeline", "discord_archive_search"]) {
  for (const limit of tool.endsWith("timeline") ? [50, 100, 200, 500] : [50, 100, 200]) {
    for (let sample = 0; sample < 3; sample++) {
      dbMs = 0; dbCalls = 0;
      const args = tool.endsWith("timeline") ? { start: new Date(inventory.oldest).toISOString(), end: new Date(Date.parse(inventory.newest) + 1).toISOString(), limit } : { query: "project", limit };
      const started = performance.now();
      const response = await handler.fetch(new Request("https://benchmark.invalid/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-03-26" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }) }));
      const body = await response.text();
      const parsed = JSON.parse(body.startsWith("event:") ? body.split("data: ")[1].trim() : body);
      if (response.status !== 200 || parsed.error || parsed.result?.isError) throw new Error("Benchmark tool request failed; stopped without printing private response.");
      const data = parsed.result.structuredContent.data;
      results.push({ tool, limit, sample, returned: data.count, hasMore: data.hasMore, responseBytes: new TextEncoder().encode(body).length, elapsedMs: Math.round(performance.now() - started), dbHttpMs: Math.round(dbMs), dbCalls });
    }
  }
}
const report = { measuredAt: new Date().toISOString(), location: "Local Node MCP handler querying live Neon; not deployed Cloudflare CPU or billed CU-hours", inventory, results };
writeFileSync("docs/forestly-read-benchmark.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));

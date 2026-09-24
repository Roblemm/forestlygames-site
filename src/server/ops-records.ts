import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import WebSocket from "ws";
import { fullProjectValues, fullProjectWriteInput, recordsInput, resourceWriteInput, fundingWriteInput, accountWriteInput, resourceValues, fundingValues, accountValues } from "../lib/forestly-ops-contract";
neonConfig.webSocketConstructor=WebSocket;
// Explicit tables only: no caller-controlled SQL or access to credentials/admin authentication tables.
export const recordTables = {
  studios:{table:'studios',project:false}, funding_sources:{table:'funding_sources',project:false}, resources:{table:'resource_lines',project:false},accounts:{table:'ledger_accounts',project:false},
  open_roles:{table:'open_roles',project:true},activity:{table:'admin_activity_log',project:true},project_activity:{table:'project_activity_log',project:true},
  project_discord_links:{table:'project_discord_links',project:true},developers:{table:'developer_project_memberships',project:true},agreements:{table:'agreement_threads',project:true},
  risks:{table:'ops_risk_events',project:true},warnings:{table:'developer_warnings',project:true},
} as const;
export async function listOpsRecords(input:unknown, resource:keyof typeof recordTables){
  const a=recordsInput.parse(input);const config=recordTables[resource];
  if(a.projectId&&!config.project)throw Error('This resource has no project filter.');
  const key = resource==='developers'?sql`r.discord_user_id || ':' || r.project_id::text`:resource==='agreements'?sql`r.thread_id`:sql`r.id::text`;
  const rows=await getDb().execute(sql`SELECT r.*,${key} as "recordKey" ${['studios','funding_sources','resource_lines','ledger_accounts'].includes(config.table)?sql`,r.updated_at::text AS "updatedAt"`:sql``} FROM ${sql.identifier(config.table)} r WHERE (${a.id??null}::text is null or ${key}=${a.id??null}::text) AND (${a.afterId??null}::text is null or ${key}>${a.afterId??null}::text) ${config.project?sql`AND (${a.projectId??null}::uuid is null or r.project_id=${a.projectId??null}::uuid)`:sql``} ORDER BY ${key} LIMIT ${a.limit+1}`);
  const items=rows.rows.slice(0,a.limit);return {resource,rows:items,hasMore:rows.rows.length>a.limit,nextAfterId:rows.rows.length>a.limit?items.at(-1)?.recordKey:null};
}
const writers={projects:{schema:fullProjectWriteInput,full:fullProjectValues,table:"projects"},resources:{schema:resourceWriteInput,full:resourceValues,table:'resource_lines'},funding_sources:{schema:fundingWriteInput,full:fundingValues,table:'funding_sources'},accounts:{schema:accountWriteInput,full:accountValues,table:'ledger_accounts'}};
export async function writeOpsRecord(input:unknown,resource:keyof typeof writers){
 const pool=new Pool({connectionString:process.env.DATABASE_URL}),client=await pool.connect();
 try {return await runOpsRecordMutation(input,resource,client);} finally {client.release();await pool.end();}
}
export async function runOpsRecordMutation(input:unknown,resource:keyof typeof writers,client:Pick<PoolClient,"query">){
 const config=writers[resource],a=config.schema.parse(input);const values=a.kind==='create'?config.full.parse(a.values):a.values;
 if(a.kind==='update' && 'originalDeadline' in values)throw Error('Original Deadline is immutable; update Target Deadline instead.');
 if(!Object.keys(values).length)throw Error('Provide at least one field.');
 if(a.kind==='update'&&!a.expectedUpdatedAt)throw Error('Read the current updatedAt before updating.');
 const payload=JSON.stringify({resource,...a});
 try{
  await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[a.requestId]);
  const prior=(await client.query("SELECT event_type,metadata->'request'=$2::jsonb AS matches,after FROM admin_activity_log WHERE id=$1",[a.requestId,payload])).rows[0];
  if(prior){if(!prior.matches||prior.event_type!==`mcp.${resource}.${a.kind}`)throw Error('Request ID already used.');await client.query('COMMIT');return {replayed:true,record:prior.after};}
  const old=(await client.query(`SELECT *,updated_at::text AS version FROM ${config.table} WHERE id=$1 FOR UPDATE`,[a.id])).rows[0];
  if(a.kind==='create'&&old)throw Error('Record already exists.');
  if(a.kind==='update'&&(!old||!(await client.query('SELECT $1::timestamptz=$2::timestamptz AS same',[old.version,a.expectedUpdatedAt])).rows[0].same))throw Error('Record changed or not found; read it again.');
  if(resource==='projects') {
    const combined={...old,...Object.fromEntries(Object.entries(values).map(([k,v])=>[k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),v]))};
    if(combined.is_overhead && combined.counts_against_studio_cap)throw Error('Overhead projects must not count against the studio cap. Set countsAgainstStudioCap=false.');
  }
  // Keys come only from strict Zod object schemas above, never from unchecked SQL identifiers.
  const entries=Object.entries(values).map(([k,v])=>[k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),v] as const);
  if(a.dryRun){await client.query('ROLLBACK');return {dryRun:true,before:old??null,after:{...old,id:a.id,...Object.fromEntries(entries)}};}
  const record=(await client.query(a.kind==='create'?`INSERT INTO ${config.table}(id,${entries.map(e=>e[0]).join(',')}) VALUES($1,${entries.map((_,i)=>'$'+(i+2)).join(',')}) RETURNING *,updated_at::text AS "updatedAt"`:`UPDATE ${config.table} SET ${entries.map((e,i)=>e[0]+'=$'+(i+2)).join(',')},updated_at=clock_timestamp() WHERE id=$1 RETURNING *,updated_at::text AS "updatedAt"`,[a.id,...entries.map(e=>e[1])])).rows[0];
  await client.query("INSERT INTO admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,after,metadata) VALUES($1,'Forestly MCP owner','forestly-owner',$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb)",[a.requestId,`mcp.${resource}.${a.kind}`,a.reason,resource,a.id,JSON.stringify(old??null),JSON.stringify(record),JSON.stringify({request:JSON.parse(payload)})]);
  if(resource==='projects') await client.query("INSERT INTO project_activity_log(project_id,event_type,summary,actor_label,before,after,metadata) VALUES($1,$2,$3,'Forestly MCP owner',$4::jsonb,$5::jsonb,$6::jsonb)",[a.id,`mcp.projects.${a.kind}`,a.reason,JSON.stringify(old??null),JSON.stringify(record),JSON.stringify({requestId:a.requestId})]);
  await client.query('COMMIT');return {replayed:false,record};
 }catch(e){await client.query('ROLLBACK');throw e;}
}

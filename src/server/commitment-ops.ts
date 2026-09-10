import { encodeBudgetItemName } from "../lib/commitment-person-slot";
import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import WebSocket from "ws";
import { commitmentCreateInput, commitmentUpdateInput, commitmentDeleteInput } from "../lib/forestly-ops-contract";
import { cents, parseAmount } from "../lib/budget/money";
neonConfig.webSocketConstructor = WebSocket;
type Kind = "create" | "update" | "delete";
const schemas = {create:commitmentCreateInput,update:commitmentUpdateInput,delete:commitmentDeleteInput};
export async function writeOpsCommitment(input: unknown, kind: Kind) {
  const a = schemas[kind].parse(input);
  const pool = new Pool({connectionString:process.env.DATABASE_URL}); const client = await pool.connect();
  try { return await runCommitmentMutation(a,kind,client); } finally { client.release(); await pool.end(); }
}
export async function runCommitmentMutation(input: unknown, kind: Kind, client: Pick<PoolClient,"query">) {
  const a = schemas[kind].parse(input); const payload=JSON.stringify({kind,...a});
  try {
    await client.query('BEGIN');
    // Serialize retries before looking up their audit entry, including create/delete retries.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[a.requestId]);
    const prior=(await client.query("SELECT event_type,metadata->'request'=$2::jsonb AS matches,after FROM admin_activity_log WHERE id=$1",[a.requestId,payload])).rows[0];
    if(prior){if(!prior.matches || prior.event_type!==`mcp.commitment.${kind}`) throw Error('Request ID was already used for a different operation.');await client.query('COMMIT');return {replayed:true,commitment:prior.after};}
    const project=(await client.query('SELECT id,name FROM projects WHERE id=$1',[a.projectId])).rows[0];if(!project)throw Error('Project not found.');
    const old=(await client.query('SELECT *,updated_at::text AS "version" FROM commitments WHERE id=$1 FOR UPDATE',[a.commitmentId])).rows[0];
    if(kind==='create' && old)throw Error('Commitment ID already exists.');
    if(kind!=='create' && (!old || old.project_id!==a.projectId))throw Error('Commitment does not belong to this project.');
    if('expectedUpdatedAt' in a && !(await client.query('SELECT $1::timestamptz=$2::timestamptz AS same',[old.version,a.expectedUpdatedAt])).rows[0].same)throw Error('Commitment changed. Read it again before updating.');
    const ledger=(await client.query("SELECT count(*)::int AS count,coalesce(sum(amount) filter(where status='Recorded'),0)::text AS paid,coalesce(sum(amount) filter(where status='Pending'),0)::text AS pending FROM payments WHERE commitment_id=$1",[a.commitmentId])).rows[0];
    const mapping={personLabel:'person_label',amount:'amount',currency:'currency',dueDate:'due_date',status:'status',agreementNeedsReview:'agreement_needs_review',isLocked:'is_locked',notes:'notes'};
    const next: Record<string,unknown>={...old};
    const values = ('values' in a?a.values:'patch' in a?a.patch:{}) as Record<string,unknown>;
    for(const [key,value] of Object.entries(values)) {
      if (key === 'budgetItemName') next.person_label = encodeBudgetItemName(String(value));
      else next[mapping[key as keyof typeof mapping]]=value;
    }
    if(kind==='delete' && ledger.count>0)throw Error('Cannot delete a commitment with payment history. Cancel it instead.');
    if(kind!=='delete') {
      next.amount=parseAmount(String(next.amount));
      if(old && next.currency!==old.currency && ledger.count>0)throw Error('Cannot change currency after payment history exists.');
      if(kind==='create' && next.status==='PAID')throw Error('New commitments cannot start PAID; record a payment first.');
      if(values.status==='PAID' && cents(ledger.paid)<cents(String(next.amount)))throw Error('Recorded payments do not cover the commitment.');
      // Match existing paid-status derivation, preserving cancellation and reopening increased obligations.
      if(next.status!=='CANCELLED') {
        if(cents(ledger.paid)>=cents(String(next.amount)))next.status='PAID';
        else if(next.status==='PAID')next.status='APPROVED';
      }
      if(cents(ledger.pending)>Math.max(0,cents(String(next.amount))-cents(ledger.paid)))throw Error('Pending payment exceeds the new balance. Correct the pending payment first.');
    }
    if(a.dryRun){await client.query('ROLLBACK');return {dryRun:true,before:old??null,commitment:kind==='delete'?null:next,ledger};}
    let changed=null;
    if(kind==='delete') await client.query('DELETE FROM commitments WHERE id=$1',[a.commitmentId]);
    else if(kind==='create') {
      // Serialize automatic public-code allocation among MCP creators; DB unique constraint handles admin races.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('mcp.commitment.codes',0))");
      const code='publicCode' in a&&a.publicCode?a.publicCode:(await client.query("SELECT 'C'||case when n<1000 then lpad(n::text,3,'0') else n::text end AS code FROM (SELECT coalesce(max(substring(public_code from 2)::bigint),0)+1 AS n FROM commitments WHERE public_code ~ '^C[0-9]+$') q")).rows[0].code;
      changed=(await client.query('INSERT INTO commitments(id,project_id,public_code,person_label,amount,currency,due_date,status,agreement_needs_review,is_locked,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *,updated_at::text AS "updatedAt"',[a.commitmentId,a.projectId,code,next.person_label,next.amount,next.currency,next.due_date,next.status,next.agreement_needs_review,next.is_locked,next.notes])).rows[0];
    } else changed=(await client.query('UPDATE commitments SET person_label=$2,amount=$3,currency=$4,due_date=$5,status=$6,agreement_needs_review=$7,is_locked=$8,notes=$9,updated_at=clock_timestamp() WHERE id=$1 RETURNING *,updated_at::text AS "updatedAt"',[a.commitmentId,next.person_label,next.amount,next.currency,next.due_date,next.status,next.agreement_needs_review,next.is_locked,next.notes])).rows[0];
    await client.query("INSERT INTO admin_activity_log(id,project_id,project_name,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,after,metadata) VALUES($1,$2,$3,'Forestly MCP owner','forestly-owner',$4,$5,'commitment',$6,$7::jsonb,$8::jsonb,$9::jsonb)",[a.requestId,a.projectId,project.name,`mcp.commitment.${kind}`,a.reason,a.commitmentId,JSON.stringify(old??null),JSON.stringify(changed),JSON.stringify({request:JSON.parse(payload)})]);
    await client.query("INSERT INTO project_activity_log(project_id,event_type,summary,actor_label,before,after,metadata) VALUES($1,$2,$3,'Forestly MCP owner',$4::jsonb,$5::jsonb,$6::jsonb)",[a.projectId,`mcp.commitment.${kind}`,a.reason,JSON.stringify(old??null),JSON.stringify(changed),JSON.stringify({requestId:a.requestId})]);
    await client.query('COMMIT');return {replayed:false,commitment:changed,ledger};
  }catch(error){await client.query('ROLLBACK');throw error;}
}

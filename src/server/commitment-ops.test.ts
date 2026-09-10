import assert from 'node:assert/strict';
import {test,beforeEach,after} from 'node:test';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import type {PoolClient} from '@neondatabase/serverless';
import {runCommitmentMutation} from './commitment-ops';
import {runOpsRecordMutation} from './ops-records';
const pg=new PGlite(),projectId=randomUUID(),commitmentId=randomUUID();
const client={query:(text:string,params?:unknown[])=>pg.query(text,params)} as unknown as Pick<PoolClient,'query'>;
beforeEach(async()=>{await pg.exec(`DROP SCHEMA public CASCADE;CREATE SCHEMA public;
 CREATE TABLE projects(id uuid primary key,name text);
 CREATE TABLE commitments(id uuid primary key,project_id uuid references projects,public_code text unique,person_label text,amount numeric(14,2),currency text,due_date date,status text,agreement_needs_review boolean,is_locked boolean,notes text,updated_at timestamptz default now());
 CREATE TABLE payments(id uuid primary key,commitment_id uuid references commitments,amount numeric(14,2),status text);
 CREATE TABLE admin_activity_log(id uuid primary key,project_id uuid,project_name text,actor_label text,actor_user_id text,event_type text,summary text check(summary<>'force rollback'),target_type text,target_id text,before jsonb,after jsonb,metadata jsonb);
 CREATE TABLE project_activity_log(project_id uuid,event_type text,summary text,actor_label text,before jsonb,after jsonb,metadata jsonb);
 CREATE TABLE funding_sources(id uuid primary key,name text not null,notes text,updated_at timestamptz default now());
 INSERT INTO projects VALUES('${projectId}','Overhead');
 INSERT INTO commitments(id,project_id,public_code,person_label,amount,currency,status,notes) VALUES('${commitmentId}','${projectId}','C076','Crusty',75,'USD','APPROVED','Preserve these notes');`);});
after(()=>pg.close());
async function update(patch:Record<string,unknown>,extras={}) {const row=(await pg.query<{v:string}>('select updated_at::text as v from commitments where id=$1',[commitmentId])).rows[0];return {commitmentId,projectId,requestId:randomUUID(),reason:'Owner requested correction',expectedUpdatedAt:row.v,patch,...extras};}
test('C076 amount correction preserves history and fields; retries and stale edits are safe',async()=>{
 const a=await update({amount:'90'});await runCommitmentMutation(a,'update',client);
 assert.equal((await runCommitmentMutation(a,'update',client)).replayed,true);
 const row=(await pg.query('select * from commitments')).rows[0] as any;
 assert.equal(row.amount,'90.00');assert.equal(row.notes,'Preserve these notes');assert.equal(row.status,'APPROVED');
 assert.equal((await pg.query('select * from payments')).rows.length,0);
 await assert.rejects(runCommitmentMutation({...a,requestId:randomUUID()},'update',client),/changed/);
 await assert.rejects(runCommitmentMutation({...a,patch:{amount:'100'}},'update',client),/different operation/);
});
test('preview and audit failure leave commitment untouched',async()=>{
 await runCommitmentMutation(await update({amount:'90'},{dryRun:true}),'update',client);
 await assert.rejects(runCommitmentMutation(await update({amount:'90'},{reason:'force rollback'}),'update',client));
 assert.equal((await pg.query<{amount:string}>('select amount from commitments')).rows[0].amount,'75.00');
 assert.equal((await pg.query('select * from admin_activity_log')).rows.length,0);
});
test('payment history locks currency, pending balance, deletion and paid-state derivation',async()=>{
 await pg.query("insert into payments values($1,$2,75,'Recorded')",[randomUUID(),commitmentId]);
 await pg.query("update commitments set status='PAID'");
 await runCommitmentMutation(await update({amount:'90'}),'update',client);
 assert.equal((await pg.query<{status:string}>('select status from commitments')).rows[0].status,'APPROVED');
 await assert.rejects(runCommitmentMutation(await update({currency:'Robux'}),'update',client),/currency/);
 await assert.rejects(runCommitmentMutation(await update({status:'PAID'}),'update',client),/cover/);
 const a=await update({}); const {patch,...deletion}=a;
 await assert.rejects(runCommitmentMutation(deletion,'delete',client),/history/);
 await pg.query("insert into payments values($1,$2,10,'Pending')",[randomUUID(),commitmentId]);
 await assert.rejects(runCommitmentMutation(await update({amount:'80'}),'update',client),/Pending/);
});
test('create and delete commitments audit and replay without duplicates',async()=>{
 const id=randomUUID(),a={commitmentId:id,projectId,requestId:randomUUID(),reason:'New approved agreement',values:{personLabel:'Builder',amount:'20',currency:'USD',dueDate:null,status:'APPROVED',agreementNeedsReview:true,isLocked:false,notes:null}};
 const created=await runCommitmentMutation(a,'create',client);assert.equal((created as any).commitment.public_code,'C077');
 assert.equal((await runCommitmentMutation(a,'create',client)).replayed,true);
 const d={commitmentId:id,projectId,requestId:randomUUID(),reason:'Remove mistaken agreement',expectedUpdatedAt:(created as any).commitment.updatedAt,dryRun:false};
 await runCommitmentMutation(d,'delete',client);assert.equal((await runCommitmentMutation(d,'delete',client)).replayed,true);
});
test('reference writes preserve omitted fields, enforce full creates, audit atomically and replay',async()=>{
 const a={id:randomUUID(),requestId:randomUUID(),reason:'Record funding source',kind:'create',values:{name:'Owner',notes:'Keep'}};
 const created=await runOpsRecordMutation(a,'funding_sources',client);
 assert.equal((await runOpsRecordMutation(a,'funding_sources',client)).replayed,true);
 const edit={...a,kind:'update',requestId:randomUUID(),expectedUpdatedAt:created.record.updatedAt,values:{name:'Management'}};
 const changed=await runOpsRecordMutation(edit,'funding_sources',client);assert.equal(changed.record.notes,'Keep');
 await assert.rejects(runOpsRecordMutation({...edit,requestId:randomUUID()},'funding_sources',client),/changed/);
 await assert.rejects(runOpsRecordMutation({...edit,requestId:randomUUID(),expectedUpdatedAt:changed.record.updatedAt,reason:'force rollback'},'funding_sources',client));
 await assert.rejects(runOpsRecordMutation({...a,id:randomUUID(),requestId:randomUUID(),values:{notes:'Missing name'}},'funding_sources',client));
});

test('full project configuration updates budgets atomically and rejects contradictory overhead settings',async()=>{
 await pg.exec('ALTER TABLE projects ADD updated_at timestamptz default now(),ADD project_budget_amount numeric,ADD is_overhead boolean default false,ADD counts_against_studio_cap boolean default true');
 const v=(await pg.query<{v:string}>('select updated_at::text as v from projects')).rows[0].v;
 const a={id:projectId,kind:'update',requestId:randomUUID(),reason:'Owner approved revised budget',expectedUpdatedAt:v,values:{projectBudgetAmount:'500',name:'Revised'}};
 const changed=await runOpsRecordMutation(a,'projects',client);
 assert.equal(changed.record.project_budget_amount,'500');
 assert.equal((await pg.query('select * from project_activity_log')).rows.length,1);
 await assert.rejects(runOpsRecordMutation({...a,requestId:randomUUID(),expectedUpdatedAt:changed.record.updatedAt,values:{isOverhead:true}},'projects',client),/Overhead/);
 const preview=await runOpsRecordMutation({...a,requestId:randomUUID(),expectedUpdatedAt:changed.record.updatedAt,values:{isOverhead:true,countsAgainstStudioCap:false},dryRun:true},'projects',client);
 assert.equal(preview.dryRun,true);
});


test('MCP creates generic budget items without a person and preserves their identity on update', async () => {
 for (const name of ['Bonus pool', 'QA - Launch', 'Marketing reserve']) {
  const id=randomUUID();
  await runCommitmentMutation({commitmentId:id,projectId,requestId:randomUUID(),reason:'Create requested budget item',values:{budgetItemName:name,amount:'100',currency:'USD',dueDate:null,status:'PLANNED',agreementNeedsReview:false,isLocked:false,notes:null}},'create',client);
  const row=(await pg.query<{person_label:string,updated_at:string}>('select person_label,updated_at::text from commitments where id=$1',[id])).rows[0];
  const { describeDiscordCommitmentIdentity } = await import('../lib/commitment-person-slot');
  assert.equal(describeDiscordCommitmentIdentity(row.person_label).budgetItemName,name);
  await runCommitmentMutation({commitmentId:id,projectId,requestId:randomUUID(),reason:'Adjust requested budget item',expectedUpdatedAt:row.updated_at,patch:{amount:'125'}},'update',client);
  assert.equal((await pg.query<{person_label:string}>('select person_label from commitments where id=$1',[id])).rows[0].person_label,row.person_label);
 }
});

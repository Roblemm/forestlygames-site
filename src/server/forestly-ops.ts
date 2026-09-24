import { describeDiscordCommitmentIdentity } from "../lib/commitment-person-slot";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { projectsInput, expensesInput, paymentsInput, projectUpdateInput, commitmentListInput } from "../lib/forestly-ops-contract";
import { paymentWriteInput, paymentDeleteInput } from "../lib/forestly-ops-contract";
import { mutatePayment, paymentVersion } from "../lib/budget/payment-mutations";

export async function listOpsProjects(input: unknown) {
  const a = projectsInput.parse(input);
  const rows = await getDb().execute(sql`select p.*,s.name as studio,p.project_lead,p.target_deadline,p.actual_release_date,p.priority,p.last_update,p.notes,p.internal_notes,p.updated_at::text as "updatedAt",p.archived_at,p.is_overhead
    from projects p join studios s on s.id=p.owning_studio_id
    where (${a.projectId ?? null}::uuid is null or p.id=${a.projectId ?? null}::uuid)
    and (${a.afterId ?? null}::uuid is null or p.id>${a.afterId ?? null}::uuid)
    and (${a.search ?? null}::text is null or p.name ilike ${`%${a.search ?? ""}%`})
    order by p.id limit ${a.limit + 1}`);
  const items = rows.rows.slice(0, a.limit);
  return { projects: items, hasMore: rows.rows.length > a.limit, nextAfterId: rows.rows.length > a.limit ? items.at(-1)?.id : null, observedAt: new Date().toISOString() };
}

/** Sum recorded payment rows once, retain currency/status, and leave cancelled-commitment payments visible. */
export async function getOpsExpenses(input: unknown) {
  const a = expensesInput.parse(input);
  const rows = await getDb().execute(sql`select p.id as "projectId",p.name as project,s.name as studio,c.currency,
    pay.status as "paymentStatus",c.status as "commitmentStatus",count(*)::int as "paymentCount",sum(pay.amount)::text as amount
    from payments pay join commitments c on c.id=pay.commitment_id join projects p on p.id=c.project_id join studios s on s.id=p.owning_studio_id
    where pay.paid_at>=${a.start}::date and pay.paid_at<${a.end}::date
      and (${a.projectId ?? null}::uuid is null or p.id=${a.projectId ?? null}::uuid)
    group by p.id,p.name,s.name,c.currency,pay.status,c.status order by p.name,c.currency,pay.status,c.status`);
  return { rows: rows.rows, start: a.start, endExclusive: a.end, accounting: "Recorded payments represent recorded spend; Pending is not paid. Other statuses are returned separately. Amounts are decimal strings in the commitment's native currency; do not sum currencies or assume a currency conversion. Payments tied to cancelled commitments remain visible. Date filter uses paid_at, which is also a stored timestamp for Pending rows.", observedAt: new Date().toISOString() };
}

export async function listOpsPayments(input: unknown) {
  const a = paymentsInput.parse(input);
  const rows = await getDb().execute(sql`select pay.id,pay.commitment_id as "commitmentId",p.id as "projectId",p.name as project,c.person_label,c.currency,pay.amount::text,pay.status,pay.paid_at,c.status as "commitmentStatus",pay.method,pay.reference,pay.notes
    from payments pay join commitments c on c.id=pay.commitment_id join projects p on p.id=c.project_id
    where pay.paid_at>=${a.start}::date and pay.paid_at<${a.end}::date
    and (${a.projectId ?? null}::uuid is null or p.id=${a.projectId ?? null}::uuid)
    and (${a.afterId ?? null}::uuid is null or pay.id>${a.afterId ?? null}::uuid)
    order by pay.id limit ${a.limit + 1}`);
  const items = rows.rows.slice(0, a.limit);
  return { payments: items.map(row => ({ ...row, version: paymentVersion({ amount: String(row.amount), status: String(row.status), paidAt: row.paid_at as Date | string, method: row.method as string | null, reference: row.reference as string | null, notes: row.notes as string | null }) })), hasMore: rows.rows.length > a.limit, nextAfterId: rows.rows.length > a.limit ? items.at(-1)?.id : null };
}

export async function writeOpsPayment(input: unknown) {
  const a = paymentWriteInput.parse(input);
  return mutatePayment({ kind: a.kind, paymentId: a.paymentId, commitmentId: a.commitmentId, projectId: a.projectId,
    actorLabel: "Forestly MCP owner", actorUserId: "forestly-owner", requestKey: a.requestId, auditRequest: a,
    reason: a.reason, expectedCurrency: a.currency, expected: a.expectedVersion,
    expectedRemaining: a.expectedRemaining === undefined ? undefined : Number(a.expectedRemaining), values: { ...a.values } });
}

export async function listOpsCommitments(input: unknown) {
  const a = commitmentListInput.parse(input);
  const rows = await getDb().execute(sql`select c.id,c.project_id as "projectId",p.name as project,c.person_label,c.amount::text,c.currency,c.status,c.due_date,c.public_code,c.notes,c.updated_at::text as "updatedAt",c.is_locked,c.agreement_needs_review,
    coalesce(sum(pay.amount) filter(where pay.status='Recorded'),0)::text as "recordedPaid",
    coalesce(sum(pay.amount) filter(where pay.status='Pending'),0)::text as pending,
    (c.amount-coalesce(sum(pay.amount) filter(where pay.status='Recorded'),0))::text as "amountLessRecordedPaid"
    from commitments c join projects p on p.id=c.project_id left join payments pay on pay.commitment_id=c.id
    where (${a.projectId ?? null}::uuid is null or c.project_id=${a.projectId ?? null}::uuid)
    and (${a.afterId ?? null}::uuid is null or c.id>${a.afterId ?? null}::uuid)
    and (${a.commitmentId ?? null}::uuid is null or c.id=${a.commitmentId ?? null}::uuid)
    and (${a.publicCode ?? null}::text is null or c.public_code=${a.publicCode ?? null})
    and (${a.status ?? null}::text is null or c.status=${a.status ?? null})
    and (${a.search ?? null}::text is null or c.person_label ilike ${`%${a.search ?? ""}%`} or c.public_code ilike ${`%${a.search ?? ""}%`})
    group by c.id,p.name order by c.id limit ${a.limit + 1}`);
  const items = rows.rows.slice(0, a.limit);
  return { commitments: items.map(row => ({ ...row, identity: describeDiscordCommitmentIdentity(String(row.person_label)) })), hasMore: rows.rows.length > a.limit, nextAfterId: rows.rows.length > a.limit ? items.at(-1)?.id : null, interpretation: "Native currency. amountLessRecordedPaid is arithmetic, not a promise that cancelled/planned commitments are payable. Negative values expose overpayment; Pending is not recorded paid." };
}

/** One SQL statement makes the project mutation and both existing audit logs atomic. */
export async function updateOpsProject(input: unknown) {
  const a = projectUpdateInput.parse(input);
  const payload = JSON.stringify(a);
  const prior = await getDb().execute<{ matches: boolean; after: unknown }>(sql`select event_type='mcp.project.update' and metadata->'request'=${payload}::jsonb as matches,after from admin_activity_log where id=${a.requestId}::uuid`);
  if (prior.rows.length) {
    if (!prior.rows[0].matches) throw new Error("Request ID was already used for a different operation.");
    return { replayed: true, project: prior.rows[0].after };
  }
  const patch = JSON.stringify(a.patch);
  const rows = await getDb().execute(sql`with old as materialized (
      select * from projects where id=${a.projectId}::uuid and updated_at=${a.expectedUpdatedAt}::timestamptz for update
    ), changed as (
      update projects p set
        name=case when ${patch}::jsonb ? 'name' then ${patch}::jsonb->>'name' else p.name end,
        status=case when ${patch}::jsonb ? 'status' then ${patch}::jsonb->>'status' else p.status end,
        notes=case when ${patch}::jsonb ? 'notes' then ${patch}::jsonb->>'notes' else p.notes end,
        internal_notes=case when ${patch}::jsonb ? 'internalNotes' then ${patch}::jsonb->>'internalNotes' else p.internal_notes end,
        start_date=case when ${patch}::jsonb ? 'startDate' then (${patch}::jsonb->>'startDate')::date else p.start_date end,
        actual_release_date=case when ${patch}::jsonb ? 'actualReleaseDate' then (${patch}::jsonb->>'actualReleaseDate')::date else p.actual_release_date end,
        archived_at=case when ${patch}::jsonb ? 'archivedAt' then (${patch}::jsonb->>'archivedAt')::timestamptz else p.archived_at end,
        project_lead=case when ${patch}::jsonb ? 'projectLead' then ${patch}::jsonb->>'projectLead' else p.project_lead end,
        target_deadline=case when ${patch}::jsonb ? 'targetDeadline' then (${patch}::jsonb->>'targetDeadline')::date else p.target_deadline end,
        last_update=case when ${patch}::jsonb ? 'lastUpdate' then ${patch}::jsonb->>'lastUpdate' else p.last_update end,
        priority=case when ${patch}::jsonb ? 'priority' then ${patch}::jsonb->>'priority' else p.priority end,
        updated_at=clock_timestamp()
      from old where p.id=old.id returning p.*
    ), audit as (
      insert into admin_activity_log(id,project_id,project_name,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,after,metadata)
      select ${a.requestId}::uuid,c.id,c.name,'Forestly MCP owner','forestly-owner','mcp.project.update',${a.reason},'project',c.id::text,to_jsonb(old),to_jsonb(c),jsonb_build_object('request',${payload}::jsonb) from changed c join old on old.id=c.id returning id
    ), project_audit as (
      insert into project_activity_log(project_id,event_type,summary,actor_label,before,after,metadata)
      select c.id,'mcp.project.update',${a.reason},'Forestly MCP owner',to_jsonb(old),to_jsonb(c),jsonb_build_object('requestId',${a.requestId}::text) from changed c join old on old.id=c.id returning id
    ) select c.id,c.name,c.project_lead,c.target_deadline,c.last_update,c.priority,c.updated_at::text as "updatedAt" from changed c cross join audit cross join project_audit`);
  if (!rows.rows.length) throw new Error("Project changed or does not exist. Read it again before updating.");
  return { replayed: false, project: rows.rows[0] };
}

export async function deleteOpsPayment(input:unknown){
 const a=paymentDeleteInput.parse(input);
 return mutatePayment({kind:'delete',paymentId:a.paymentId,commitmentId:a.commitmentId,projectId:a.projectId,actorLabel:'Forestly MCP owner',actorUserId:'forestly-owner',requestKey:a.requestId,auditRequest:a,reason:a.reason,expectedCurrency:a.currency,expected:a.expectedVersion});
}

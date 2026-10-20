import {sql} from 'drizzle-orm';
import {getDb,type Db} from '@/db';
import {getOverheadDashboardData} from './overhead';
import {forecastOverhead,overheadOccurrenceKey} from '../overhead';
import {overheadBillId} from '../overhead-occurrence';
/** One atomic insert/audit; preparation reserves a plan and never authorizes a new rate or pays it. */
export async function prepareOverheadBill(scheduleId:string,dueOn:string,actor:string,db:Db=getDb()){
 const data=await getOverheadDashboardData(db),schedule=data.schedules.find(s=>s.id===scheduleId),id=overheadBillId(scheduleId,dueOn);
 const existing=data.commitments.find(c=>c.id===id);
 if(existing)return {id,projectId:existing.projectId};
 const occurrence=forecastOverhead(data,2,true).find(r=>r.scheduleId===scheduleId&&r.dueOn===dueOn);
 if(!schedule||!occurrence||occurrence.forecast===null||occurrence.forecast<=0)throw Error('This occurrence is already covered or no longer scheduled. Refresh overhead.');
 const notes=`${overheadOccurrenceKey(scheduleId,dueOn)}\nScheduled cost prepared as a plan; approval and payment are separate.\n${schedule.notes??''}\nSource: ${schedule.sourceEvidence}`;
 await db.execute(sql`WITH inserted AS (INSERT INTO commitments(id,project_id,person_label,amount,currency,status,due_date,agreement_needs_review,is_locked,notes,public_code)
 SELECT ${id}::uuid,${schedule.projectId}::uuid,${'Budget item - '+schedule.name},${occurrence.forecast.toFixed(2)}::numeric,${schedule.currency},'PLANNED',${dueOn}::date,false,false,${notes},${'OH-'+scheduleId.slice(0,8)+'-'+dueOn.replaceAll('-','')} FROM overhead_schedules WHERE id=${scheduleId}::uuid AND active=true AND updated_at=${schedule.updatedAt}::timestamptz ON CONFLICT(id) DO NOTHING RETURNING *)
 INSERT INTO admin_activity_log(id,actor_label,event_type,summary,target_type,target_id,project_id,after,metadata)
 SELECT gen_random_uuid(),${actor},'overhead_bill_prepared',${'Prepared '+schedule.name+' '+dueOn},'commitment',id::text,project_id,to_jsonb(inserted),jsonb_build_object('scheduleId',${scheduleId}::text,'dueOn',${dueOn}::text,'paymentRecorded',false) FROM inserted`);
 const saved=await db.execute(sql`SELECT id FROM commitments WHERE id=${id}::uuid`);if(!saved.rows.length)throw Error("Schedule changed. Refresh overhead before preparing this bill.");
 return {id,projectId:schedule.projectId};
}

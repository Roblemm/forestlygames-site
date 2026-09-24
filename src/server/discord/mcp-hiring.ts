import {liveChannel,type LiveDependencies} from "./mcp-live";
import {indexHiringThreads,parseApplicantThread} from "./hiring-index";
import {sql} from "drizzle-orm";
import {getDb} from "../../db";
import {applicantCheckInput,applicantListInput,applicantGetInput,applicantNoteInput,HIRING_GUILD,APPLICATION_PARENT} from "../../lib/discord-workspace-contract";
import {slugTicketPart} from "./application-bot";
type DB=Pick<ReturnType<typeof getDb>,"execute">;
export async function listHiringApplicants(input:unknown,database?:DB){
 const a=applicantListInput.parse(input),db=database??getDb();
 const order={rating_desc:sql`rating desc nulls last,thread_id`,tier_asc:sql`tier asc nulls last,rating desc nulls last,thread_id`,role:sql`role asc nulls last,rating desc nulls last,thread_id`,recent:sql`observed_at desc,thread_id`}[a.sort];
 const rows=await db.execute<Record<string,unknown>&{thread_id:string;note_count:number}>(sql`select a.*,(select count(*)::int from discord_applicant_notes n where n.thread_id=a.thread_id) as note_count from discord_hiring_applicants a where guild_id=${a.guildId} and parent_id=${APPLICATION_PARENT}
 ${a.needsRename===undefined?sql``:a.needsRename?sql`and display_name is null`:sql`and display_name is not null`} ${a.queued===undefined?sql``:sql`and queued=${a.queued}`} ${a.role===undefined?sql``:sql`and role=${slugTicketPart(a.role)}`} ${a.status===undefined?sql``:sql`and status=${a.status}`} ${a.tier===undefined?sql``:sql`and tier=${a.tier}`} ${a.minRating===undefined?sql``:sql`and rating>=${a.minRating}`} ${a.archived===undefined?sql``:sql`and archived=${a.archived}`}
 ${!a.query?sql``:sql`and (strpos(lower(thread_name),lower(${a.query}))>0 or exists(select 1 from discord_applicant_notes n where n.thread_id=a.thread_id and strpos(lower(n.note),lower(${a.query}))>0))`}
 order by ${order} limit ${a.limit+1} offset ${a.offset}`);
 const roles=await db.execute(sql`select role,count(*)::int as count from discord_hiring_applicants where guild_id=${a.guildId} and parent_id=${APPLICATION_PARENT} group by role order by role nulls last`);
 return {applicants:rows.rows.slice(0,a.limit).map(r=>({...r,needsRename:r.display_name==null,url:`https://discord.com/channels/${a.guildId}/${r.thread_id}`})),nextOffset:rows.rows.length>a.limit?a.offset+a.limit:null,availableRoles:roles.rows,coverage:"Database index of discovered application threads, not every server member. Role means applicant specialty from the thread name, not Discord role membership. Unresolved names remain unreviewed with unknown role. observed_at is metadata sync time, not application submission time. Reuse filters/sort when paginating; concurrent changes may shift offsets. Private notes are owner-only."};
}
export async function getHiringApplicant(input:unknown,database?:DB,deps?:LiveDependencies){
 const a=applicantGetInput.parse(input),db=database??getDb();
 if(a.refresh){const thread=await liveChannel(a.threadId,HIRING_GUILD,deps);if(thread.parent_id!==APPLICATION_PARENT||![10,11,12].includes(thread.type))throw new Error("Not an application thread.");await indexHiringThreads(HIRING_GUILD,[thread],db);}
 const applicant=await db.execute(sql`select * from discord_hiring_applicants where thread_id=${a.threadId} and guild_id=${HIRING_GUILD} and parent_id=${APPLICATION_PARENT}`);
 if(!applicant.rows.length)throw new Error("Applicant not indexed. Refresh its live application thread or wait for sync; do not infer identity from a ticket owner.");
 const notes=await db.execute(sql`select id,note,author_label,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at from discord_applicant_notes where thread_id=${a.threadId} ${a.noteBefore?sql`and (created_at,id)<(${a.noteBefore.createdAt}::timestamptz,${a.noteBefore.id}::uuid)`:sql``} order by created_at desc,id desc limit ${a.noteLimit+1}`);
 const page=notes.rows.slice(0,a.noteLimit),last=page.at(-1);
 return {applicant:applicant.rows[0],notes:page,nextNoteBefore:notes.rows.length>a.noteLimit&&last?{createdAt:String(last.created_at),id:last.id}:null,url:`https://discord.com/channels/${HIRING_GUILD}/${a.threadId}`,noteVisibility:"Private Forestly database; never posted to Discord."};
}
export async function addApplicantNote(input:unknown,database?:DB){
 const a=applicantNoteInput.parse(input),db=database??getDb(),payload=JSON.stringify(a);
 if(!a.dryRun){const old=await db.execute<{matches:boolean;after:unknown}>(sql`select event_type='mcp.hiring.note' and metadata->'request'=${payload}::jsonb as matches,after from admin_activity_log where id=${a.requestId}::uuid`);if(old.rows.length){if(!old.rows[0].matches)throw new Error("Request ID already used for a different operation.");return {replayed:true,result:old.rows[0].after};}}
 const target=await db.execute(sql`select thread_id from discord_hiring_applicants where thread_id=${a.threadId} and guild_id=${HIRING_GUILD} and parent_id=${APPLICATION_PARENT}`);
 if(!target.rows.length)throw new Error("Applicant is not indexed; read/refresh the applicant first.");
 if(a.dryRun)return {dryRun:true,threadId:a.threadId,note:a.note,visibility:"Private database note; no Discord message is sent."};
 const result={noteId:a.requestId,threadId:a.threadId,note:a.note,visibility:"private"};
 const inserted=await db.execute(sql`with audit as (
 insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,metadata,after) values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner','mcp.hiring.note',${a.reason},'discord_application',${a.threadId},jsonb_build_object('request',${payload}::jsonb,'state','complete'),${JSON.stringify(result)}::jsonb) on conflict(id) do nothing returning id)
 insert into discord_applicant_notes(id,thread_id,note,reason) select id,${a.threadId},${a.note},${a.reason} from audit returning id`);
 if(!inserted.rows.length)throw new Error("Request already processed concurrently; read action status or retry the identical ID.");
 return {requestId:a.requestId,state:"complete",result};
}

export async function checkApplicationThread(input:unknown,database?:DB,deps?:LiveDependencies){
 const a=applicantCheckInput.parse(input),db=database??getDb();
 const thread=await liveChannel(a.threadId,HIRING_GUILD,deps);
 if(thread.parent_id!==APPLICATION_PARENT||![10,11,12].includes(thread.type))throw new Error("Not an application thread under join-the-studio.");
 const live=parseApplicantThread(thread);
 const record=await db.execute<{thread_name:string;archived:boolean}>(sql`select thread_name,archived from discord_hiring_applicants where thread_id=${a.threadId} and guild_id=${HIRING_GUILD} and parent_id=${APPLICATION_PARENT}`);
 const indexed=record.rows.length>0;
 return {threadId:a.threadId,indexed,needsIndex:!indexed,needsRename:live.displayName===null,indexMatchesLive:indexed?record.rows[0].thread_name===live.threadName&&record.rows[0].archived===live.archived:false,live,url:`https://discord.com/channels/${HIRING_GUILD}/${a.threadId}`,coverage:"Live read only. needsRename means the current name is not recognized by the staff naming convention, not proof no rename ever happened. Indexing is separate from renaming and accepting an applicant. Use forestly_get_applicant(refresh=true) to add/refresh its database record without changing Discord. Discover active/archived children with discord_list_child_threads to find threads not yet in the database."};
}

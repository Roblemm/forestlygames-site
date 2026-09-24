import {sql} from "drizzle-orm";
import {getDb} from "../../db";
import {HIRING_GUILD,APPLICATION_PARENT} from "../../lib/discord-workspace-contract";
import {inferDisplayNameFromThreadName,parseReviewFromThreadName} from "./application-bot";
export type HiringThread={id:string;name?:string;parent_id?:string|null;type:number;thread_metadata?:{archived?:boolean}|null};
export function parseApplicantThread(thread:HiringThread){
 const name=thread.name??thread.id,displayName=inferDisplayNameFromThreadName(name),review=parseReviewFromThreadName(name,displayName??"");
 return {threadId:thread.id,guildId:HIRING_GUILD,parentId:APPLICATION_PARENT,threadName:name,displayName,role:displayName?review.role:null,tier:review.tier,rating:review.rating,queued:/(?:^|-)📁(?:-|$)/u.test(name),status:name.startsWith("✅")?"accepted":name.startsWith("❌")?"declined":review.tier||review.rating?"reviewed":"unreviewed",archived:thread.thread_metadata?.archived??false};
}
export async function indexHiringThreads(guildId:string,threads:HiringThread[],db:Pick<ReturnType<typeof getDb>,"execute">=getDb()){
 if(guildId!==HIRING_GUILD)return;
 const rows=threads.filter(t=>t.parent_id===APPLICATION_PARENT&&[10,11,12].includes(t.type)).map(parseApplicantThread);
 if(!rows.length)return;
 await db.execute(sql`insert into discord_hiring_applicants(thread_id,guild_id,parent_id,thread_name,display_name,role,status,queued,tier,rating,archived,observed_at)
 select x->>'threadId',x->>'guildId',x->>'parentId',x->>'threadName',x->>'displayName',x->>'role',x->>'status',(x->>'queued')::boolean,(x->>'tier')::integer,(x->>'rating')::integer,(x->>'archived')::boolean,now() from jsonb_array_elements(${JSON.stringify(rows)}::jsonb) x
 on conflict(thread_id) do update set thread_name=excluded.thread_name,display_name=excluded.display_name,role=excluded.role,status=excluded.status,queued=excluded.queued,tier=excluded.tier,rating=excluded.rating,archived=excluded.archived,observed_at=excluded.observed_at`);
}

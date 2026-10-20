import {createHash} from 'node:crypto';
/** The same schedule/date always resolves to the same bill, including repeated clicks. */
export function overheadBillId(scheduleId:string,dueOn:string){const h=createHash('sha256').update(`forestly-overhead:${scheduleId}:${dueOn}`).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}

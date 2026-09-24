import {z} from "zod/v4";
const id=z.string().regex(/^\d{17,20}$/);
export const discordRolesInput=z.object({guildId:id}).strict();
export const discordMemberRolesInput=z.object({guildId:id,userId:id}).strict();
export const discordMemberRoleWriteInput=z.object({guildId:id,userId:id,roleId:id,action:z.enum(["add","remove"]),requestId:z.uuid(),reason:z.string().trim().min(1).max(500),dryRun:z.boolean().default(true),expectedVersion:z.string().regex(/^[a-f0-9]{64}$/).optional()}).strict().refine(a=>a.dryRun||!!a.expectedVersion,"Preview first and supply expectedVersion.");

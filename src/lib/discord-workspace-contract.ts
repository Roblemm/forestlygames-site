import {z} from "zod/v4";
import {discordAddReactionInput} from "./discord-mcp-contract";
export const HIRING_GUILD="1456519652279586992",APPLICATION_PARENT="1458395028568277022",CAREERS_PARENT="1507863923087511562";
const id=z.string().regex(/^\d{17,20}$/);
export const channelReadInput=z.object({channelId:id,guildId:id.optional()}).strict();
export const messagesReadInput=channelReadInput.extend({before:id.optional(),limit:z.number().int().min(1).max(100).default(25)});
export const messageReadInput=z.object({channelId:id,messageId:id,guildId:id.optional()}).strict();
export const liveChannelsInput=z.object({guildId:id,parentId:id.optional(),query:z.string().max(100).optional(),after:id.optional(),limit:z.number().int().min(1).max(100).default(50)}).strict();
export const reactorsInput=messageReadInput.extend({emoji:discordAddReactionInput.shape.emoji,after:id.optional(),limit:z.number().int().min(1).max(100).default(50),reactionType:z.enum(["normal","burst"]).default("normal")});
const write={requestId:z.uuid(),reason:z.string().trim().min(1).max(500),dryRun:z.boolean().default(true)};
const version=z.string().regex(/^[a-f0-9]{64}$/).optional().describe("Required for execution: expectedVersion from the dryRun preview.");
export const threadUpdateInput=z.object({threadId:id,guildId:id.optional(),name:z.string().trim().min(1).max(100).optional(),archived:z.boolean().optional(),locked:z.boolean().optional(),appliedTagIds:z.array(id).max(5).refine(tags=>new Set(tags).size===tags.length,"Duplicate tag IDs are not allowed.").optional().describe("Complete replacement tag set for a forum/media post. Omit to preserve; [] clears tags. Read parent available_tags first."),expectedVersion:version,...write}).strict().refine(a=>a.name!==undefined||a.archived!==undefined||a.locked!==undefined||a.appliedTagIds!==undefined,"Provide at least one thread change.").refine(a=>a.dryRun||!!a.expectedVersion,"Preview first and supply expectedVersion.");
export const applicantListInput=z.object({guildId:z.literal(HIRING_GUILD).default(HIRING_GUILD),queued:z.boolean().optional(),needsRename:z.boolean().optional(),role:z.string().trim().min(1).max(100).optional(),status:z.enum(["unreviewed","reviewed","accepted","declined"]).optional(),tier:z.number().int().min(1).max(3).optional(),minRating:z.number().int().min(1).max(10).optional(),archived:z.boolean().optional(),query:z.string().trim().max(100).optional(),sort:z.enum(["rating_desc","tier_asc","role","recent"]).default("rating_desc"),offset:z.number().int().min(0).max(100000).default(0),limit:z.number().int().min(1).max(100).default(30)}).strict();
export const applicantGetInput=z.object({threadId:id,refresh:z.boolean().default(false),noteBefore:z.object({createdAt:z.iso.datetime(),id:z.uuid()}).optional(),noteLimit:z.number().int().min(1).max(100).default(30)}).strict();
export const applicantReviewInput=z.object({threadId:id,action:z.enum(["rename","rate","tier","review","queue"]),displayName:z.string().trim().min(1).max(80).optional(),role:z.string().trim().min(1).max(60).optional(),rating:z.number().int().min(1).max(10).optional(),tier:z.number().int().min(1).max(3).optional(),expectedVersion:version,...write}).strict().superRefine((a,c)=>{
 if(!a.dryRun&&!a.expectedVersion)c.addIssue({code:"custom",message:"Preview first and supply expectedVersion."});
 if(a.action==="rename"&&!a.displayName)c.addIssue({code:"custom",message:"Rename requires a verified displayName."});
 if(["rate","review"].includes(a.action)&&!a.rating)c.addIssue({code:"custom",message:"This action requires rating."});
 if(["tier","review"].includes(a.action)&&!a.tier)c.addIssue({code:"custom",message:"This action requires tier."});
 if(a.action!=="rename"&&(a.displayName||a.role))c.addIssue({code:"custom",message:"displayName/role only apply to rename."});
 if(!["rate","review"].includes(a.action)&&a.rating!==undefined)c.addIssue({code:"custom",message:"rating does not apply to this action."});
 if(!["tier","review"].includes(a.action)&&a.tier!==undefined)c.addIssue({code:"custom",message:"tier does not apply to this action."});
});
export const applicantNoteInput=z.object({threadId:id,note:z.string().trim().min(1).max(5000),...write}).strict();

export const applicantCheckInput=z.object({threadId:id}).strict();

export const discordPinsInput=channelReadInput.extend({before:z.iso.datetime({offset:true}).optional(),limit:z.number().int().min(1).max(50).default(50)});
export const discordPinWriteInput=messageReadInput.extend({pinned:z.boolean(),expectedVersion:version,...write}).refine(a=>a.dryRun||!!a.expectedVersion,"Preview first and supply expectedVersion.");

import { COMMITMENT_STATUSES, COMMITMENT_STATUSES_WITHOUT_PAID } from "./budget/commitment-status";
import { PROJECT_PRIORITIES, PROJECT_STATUSES } from "./ops/project-status";
import { robloxAnalyticsCatalog } from "./roblox/analytics-catalog";
import * as z from "zod/v4";

export const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Use a valid calendar date.").describe("Calendar date YYYY-MM-DD. Range start is inclusive; range end is exclusive.");
export const analyticsMetrics = robloxAnalyticsCatalog.map(m => m.metric);
export const forestlyGroups = [
  { id: "7027091", name: "ForestlyGames" }, { id: "581282578", name: "Moonlit Studio" },
  { id: "859637776", name: "Moonlit Brainrots" }, { id: "196291309", name: "FG Strikeout" },
] as const;
export const projectsInput = z.object({ projectId: z.uuid().optional(), search: z.string().max(100).optional(), afterId: z.uuid().optional(), limit: z.number().int().min(1).max(100).default(50) }).strict();
export const expensesInput = z.object({ projectId: z.uuid().optional(), start: isoDay, end: isoDay }).strict().refine(v => v.start < v.end, "End must follow start (exclusive).");
export const paymentsInput = z.object({ projectId: z.uuid().optional(), start: isoDay, end: isoDay, afterId: z.uuid().optional(), limit: z.number().int().min(1).max(100).default(50) }).strict().refine(v => v.start < v.end, "End must follow start (exclusive).");
export const analyticsInput = z.object({
  universeId: z.string().regex(/^\d{4,20}$/), metric: z.string().refine(m => analyticsMetrics.includes(m as typeof analyticsMetrics[number]), "Use roblox_list_analytics_metrics to choose an official metric."), start: isoDay, end: isoDay,
  granularity: z.enum(["None","OneMinute","HalfHour","OneHour","OneDay","OneWeek","OneMonth"]).default("OneDay"),
  breakdown: z.array(z.string().min(1).max(100)).max(5).default([]),
  filter: z.array(z.object({dimension:z.string().min(1).max(100),values:z.array(z.string().max(200)).min(1).max(100),operation:z.enum(["In","NotIn","GreaterThan","GreaterThanOrEqual","LessThan","LessThanOrEqual","Match"])}).strict()).max(10).default([]),
  limit: z.number().int().min(1).max(1000).optional(),
}).strict().refine(v => v.start < v.end && Date.parse(v.end)-Date.parse(v.start)<=1468*86400_000,"Use an exclusive end and at most 1468 days.");
export const analyticsDimensionsInput = analyticsInput.safeExtend({ dimensions:z.array(z.string().min(1).max(100)).min(1).max(5), granularity:z.literal("None").default("None") });
export const analyticsCatalogInput = z.object({ search:z.string().max(100).optional(), metric:z.string().max(100).optional() }).strict();

export const groupInput = z.object({ groupId: z.string().refine(id => forestlyGroups.some(g => g.id === id), "Group is not approved for reads."), pageToken: z.string().max(4096).optional(), limit: z.number().int().min(1).max(100).default(50) }).strict();
export const projectUpdateInput = z.object({
  projectId: z.uuid(), requestId: z.uuid(), expectedUpdatedAt: z.string().min(10).max(50).refine(v => Number.isFinite(Date.parse(v))),
  reason: z.string().min(5).max(1000),
  patch: z.object({ name:z.string().trim().min(1).max(300).optional(), status:z.enum(PROJECT_STATUSES).describe("Website project status; exact case required. Released is a recorded state, not independent QA evidence.").optional(), notes:z.string().max(16000).nullable().optional(), internalNotes:z.string().max(16000).nullable().optional(), startDate:isoDay.nullable().optional(), actualReleaseDate:isoDay.nullable().optional(), archivedAt:z.iso.datetime({offset:true}).nullable().optional(), projectLead: z.string().max(200).describe("Display name or handle; does not grant project access or change the owning studio.").nullable().optional(), targetDeadline: isoDay.nullable().optional(), lastUpdate: z.string().max(4000).nullable().optional(), priority: z.enum(PROJECT_PRIORITIES).describe("Website project priority: low, normal, or high.").optional() }).strict().refine(v => Object.keys(v).length > 0, "Provide at least one field."),
}).strict();

export const analyticsPollInput = z.object({ universeId: z.string().regex(/^\d{4,20}$/), operationPath: z.string().max(300) }).strict();
export const groupMemberInput = z.object({ groupId: groupInput.shape.groupId, userId: z.string().regex(/^\d{1,20}$/) }).strict();
export const groupRoleChangeInput = groupMemberInput.extend({
  roleId: z.string().regex(/^\d{1,20}$/), action: z.enum(["assign", "unassign"]),
  expectedRoles: z.array(z.string().regex(/^groups\/\d+\/roles\/\d+$/)).max(100),
  requestId: z.uuid(), reason: z.string().min(5).max(1000), dryRun: z.boolean().default(true),
}).strict();
export const actionStatusInput = z.object({ requestId: z.uuid() }).strict();
const decimalAmount = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/).describe("Nonnegative decimal string, up to 2 decimal places; no currency symbols or commas. Native currency unless the field specifies USD.");
export const paymentWriteInput = z.object({
  kind: z.enum(["create", "update"]), paymentId: z.uuid(), commitmentId: z.uuid(), projectId: z.uuid(), requestId: z.uuid(),
  reason: z.string().min(5).max(1000), currency: z.string().min(1).max(20),
  expectedVersion: z.string().max(10000).optional(), expectedRemaining: decimalAmount.optional(),
  values: z.object({ amount: decimalAmount, paidAt: z.iso.datetime({ offset: true }), status: z.enum(["Recorded", "Pending"]),
    method: z.string().max(200).nullable(), reference: z.string().max(1000).nullable(), notes: z.string().max(4000).nullable(),
  }).strict(),
}).strict().refine(a => a.kind === "create" ? a.expectedRemaining !== undefined : a.expectedVersion !== undefined, "Read the current balance or payment version first.");

export const commitmentListInput = projectsInput.extend({commitmentId:z.uuid().optional(),publicCode:z.string().max(30).optional(),status:z.enum(COMMITMENT_STATUSES).describe("Exact API status code. PAID is derived from recorded payments; it cannot mark unpaid work as paid.").optional()}).strict();
export const commitmentValues = z.object({ personLabel:z.string().trim().min(1).max(300).optional().describe("Person - Role or OPEN - Role. For a non-person budget item use budgetItemName instead."), budgetItemName:z.string().trim().min(1).max(280).optional().describe("Any non-person budget item, such as bonus pool, QA budget, or marketing reserve. Mutually exclusive with personLabel."), amount:decimalAmount, currency:z.string().trim().min(1).max(20), dueDate:isoDay.nullable(), status:z.enum(COMMITMENT_STATUSES).describe("Exact API status code. PAID is derived from recorded payments; it cannot mark unpaid work as paid."), agreementNeedsReview:z.boolean(),isLocked:z.boolean(),notes:z.string().max(8000).nullable() }).strict();
export const commitmentUpdateInput = z.object({commitmentId:z.uuid(),projectId:z.uuid(),requestId:z.uuid(),reason:z.string().min(5).max(1000),expectedUpdatedAt:z.string().min(10).max(50).describe("Copy the exact updatedAt from the latest read; do not generate or round it."),patch:commitmentValues.partial().refine(v => !(v.personLabel && v.budgetItemName), "Use personLabel or budgetItemName, not both.").refine(v=>Object.keys(v).length>0,"Provide a field to update."),dryRun:z.boolean().default(false).describe("False by default: executes the write. Set true to preview without persisting changes.")}).strict();
export const commitmentCreateInput = z.object({commitmentId:z.uuid(),projectId:z.uuid(),requestId:z.uuid(),reason:z.string().min(5).max(1000),publicCode:z.string().regex(/^C[0-9]+$/).optional(),values:commitmentValues.extend({status:z.enum(COMMITMENT_STATUSES_WITHOUT_PAID).describe("New commitments cannot start PAID; record payments through the payment tool.")}).refine(v => Boolean(v.personLabel) !== Boolean(v.budgetItemName), "Provide exactly one of personLabel or budgetItemName."),dryRun:z.boolean().default(false).describe("False by default: executes the write. Set true to preview without persisting changes.")}).strict();
export const commitmentDeleteInput = z.object({commitmentId:z.uuid(),projectId:z.uuid(),requestId:z.uuid(),reason:z.string().min(5).max(1000),expectedUpdatedAt:z.string().min(10).max(50).describe("Copy the exact updatedAt from the latest read; do not generate or round it."),dryRun:z.boolean().default(true)}).strict();
export const recordsInput = z.object({id:z.string().min(1).max(100).optional(),projectId:z.uuid().optional(),afterId:z.string().min(1).max(100).optional(),limit:z.number().int().min(1).max(200).default(50)}).strict();

export const globalRecordsInput = recordsInput.omit({ projectId: true });

export const resourceValues = z.object({ownerLabel:z.string().max(200).nullable(),resourceType:z.string().min(1).max(100).describe("Free-text resource classification; read existing records for naming conventions."),amountNative:decimalAmount.nullable(),usdEquivalent:decimalAmount,sortOrder:z.number().int().min(0).max(10000)}).strict();
export const fundingValues = z.object({name:z.string().trim().min(1).max(200),notes:z.string().max(4000).nullable()}).strict();
export const accountValues = z.object({accountName:z.string().min(1).max(200),accountType:z.string().min(1).max(100).describe("Free-text bookkeeping account classification; read existing records for naming conventions."),balanceNative:z.string().regex(/^-?\d{1,14}(\.\d{1,2})?$/).nullable(),creditLimit:decimalAmount.nullable(),availableCredit:decimalAmount.nullable(),usdEquivalent:z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/),ownerLabel:z.string().max(200).nullable(),notes:z.string().max(4000).nullable(),sortOrder:z.number().int().min(0).max(10000)}).strict();
export const recordWriteBase = z.object({id:z.uuid(),requestId:z.uuid(),reason:z.string().min(5).max(1000),expectedUpdatedAt:z.string().min(10).max(50).describe("Copy the exact updatedAt from the latest read; do not generate or round it.").optional(),dryRun:z.boolean().default(false).describe("False by default: executes the write. Set true to preview without persisting changes.")});
export const resourceWriteInput = recordWriteBase.extend({kind:z.enum(["create","update"]),values:resourceValues.partial().describe("Create requires every field, including nullable fields. Update requires at least one field and expectedUpdatedAt; omitted fields are preserved, null clears nullable fields.")}).strict();
export const fundingWriteInput = recordWriteBase.extend({kind:z.enum(["create","update"]),values:fundingValues.partial().describe("Create requires every field, including nullable fields. Update requires at least one field and expectedUpdatedAt; omitted fields are preserved, null clears nullable fields.")}).strict();
export const accountWriteInput = recordWriteBase.extend({kind:z.enum(["create","update"]),values:accountValues.partial().describe("Create requires every field, including nullable fields. Update requires at least one field and expectedUpdatedAt; omitted fields are preserved, null clears nullable fields.")}).strict();

export const universeReadInput = z.object({universeId:z.string().regex(/^\d{4,20}$/)}).strict();
export const placeReadInput = universeReadInput.extend({placeId:z.string().regex(/^\d{4,20}$/)}).strict();
export const paymentDeleteInput = z.object({paymentId:z.uuid(),commitmentId:z.uuid(),projectId:z.uuid(),requestId:z.uuid(),reason:z.string().min(5).max(1000),currency:z.string().min(1).max(20),expectedVersion:z.string().min(1).max(10000)}).strict();

export const fullProjectValues = z.object({name:z.string().trim().min(1).max(300),owningStudioId:z.uuid(),fundingSourceId:z.uuid().nullable(),status:z.enum(PROJECT_STATUSES).describe("Website project status; exact case required. Released is a recorded state, not independent QA evidence."),projectBudgetAmount:decimalAmount.nullable(),robuxBudgetAlloc:decimalAmount.nullable(),countsAgainstStudioCap:z.boolean(),budgetRule:z.enum(["normal","paid_only"]),studioCapReserve:decimalAmount.nullable(),isOverhead:z.boolean(),originalDeadline:isoDay.nullable().optional().describe("Create only. Immutable original baseline; defaults to the first target deadline. Never include on updates."),startDate:isoDay.nullable(),targetDeadline:isoDay.nullable(),actualReleaseDate:isoDay.nullable(),projectLead:z.string().max(200).describe("Display name or handle; does not grant access.").nullable(),priority:z.enum(PROJECT_PRIORITIES).describe("Website project priority: low, normal, or high."),notes:z.string().max(16000).nullable(),internalNotes:z.string().max(16000).nullable(),lastUpdate:z.string().max(4000).nullable(),archivedAt:z.iso.datetime({offset:true}).nullable()}).strict();
export const fullProjectWriteInput = recordWriteBase.extend({kind:z.enum(["create","update"]),values:fullProjectValues.partial().describe("Create requires every field, including nullable fields. Update requires at least one field and expectedUpdatedAt; omitted fields are preserved, null clears nullable fields.")}).strict();

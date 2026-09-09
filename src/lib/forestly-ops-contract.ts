import * as z from "zod/v4";

export const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Use a valid calendar date.");
export const analyticsMetrics = ["DailyActiveUsers", "MonthlyActiveUsers", "Visits", "AverageSessionLengthMinutes", "AveragePlayTimeMinutesPerDAU", "TotalPlayTimeHours", "ForwardD1Retention", "ForwardD7Retention", "ForwardD30Retention", "DailyRevenue", "PayingUsers", "PayingUsersCVR", "AverageRevenuePerUser", "AverageRevenuePerPayingUser", "UniqueUsersWithImpressions", "UniqueUsersWithPlaySessions", "PeakConcurrentPlayers"] as const;
export const forestlyGroups = [
  { id: "7027091", name: "ForestlyGames" }, { id: "581282578", name: "Moonlit Studio" },
  { id: "859637776", name: "Moonlit Brainrots" }, { id: "196291309", name: "FG Strikeout" },
] as const;
export const projectsInput = z.object({ projectId: z.uuid().optional(), search: z.string().max(100).optional(), afterId: z.uuid().optional(), limit: z.number().int().min(1).max(100).default(50) }).strict();
export const expensesInput = z.object({ projectId: z.uuid().optional(), start: isoDay, end: isoDay }).strict().refine(v => v.start < v.end, "End must follow start (exclusive).");
export const paymentsInput = z.object({ projectId: z.uuid().optional(), start: isoDay, end: isoDay, afterId: z.uuid().optional(), limit: z.number().int().min(1).max(100).default(50) }).strict().refine(v => v.start < v.end, "End must follow start (exclusive).");
export const analyticsInput = z.object({ universeId: z.string().regex(/^\d{4,20}$/), metric: z.enum(analyticsMetrics), start: isoDay, end: isoDay }).strict().refine(v => v.start < v.end && Date.parse(v.end) - Date.parse(v.start) <= 90 * 86400_000, "Use an exclusive end and at most 90 days.");
export const groupInput = z.object({ groupId: z.string().refine(id => forestlyGroups.some(g => g.id === id), "Group is not approved for reads."), pageToken: z.string().max(4096).optional(), limit: z.number().int().min(1).max(100).default(50) }).strict();
export const projectUpdateInput = z.object({
  projectId: z.uuid(), requestId: z.uuid(), expectedUpdatedAt: z.string().min(10).max(50).refine(v => Number.isFinite(Date.parse(v))),
  reason: z.string().min(5).max(1000),
  patch: z.object({ projectLead: z.string().max(200).nullable().optional(), targetDeadline: isoDay.nullable().optional(), lastUpdate: z.string().max(4000).nullable().optional(), priority: z.enum(["low", "normal", "high", "urgent"]).optional() }).strict().refine(v => Object.keys(v).length > 0, "Provide at least one field."),
}).strict();

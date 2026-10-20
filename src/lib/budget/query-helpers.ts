import { and, eq, isNull, or, sql } from "drizzle-orm";

import { projects, studios } from "@/db/schema";

export function notArchivedFilter() {
  return isNull(projects.archivedAt);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function gmgPaymentProjectFilter() {
  return and(
    eq(studios.slug, "gmg"),
    eq(projects.countsAgainstStudioCap, true),
    or(eq(projects.isOverhead, false), advertisingExpenseProjectFilter()),
  );
}

/** Explicit studio Advertising bucket, independent of names or generic management Overhead. */
export function advertisingExpenseProjectFilter() {
  return sql`exists(select 1 from advertising_budgets advertising_category where advertising_category.expense_project_id=${projects.id})`;
}

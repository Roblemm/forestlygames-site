import { and, eq, isNull } from "drizzle-orm";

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
    eq(projects.isOverhead, false),
    notArchivedFilter(),
  );
}

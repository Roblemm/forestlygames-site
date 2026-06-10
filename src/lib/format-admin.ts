import { parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";

/** Compact studio label for tight table columns (full name stays in tooltips). */
export function studioShorthandFromSlug(slug: string): string {
  const s = slug.toLowerCase();
  if (s === "gmg") return "PartnerStudio";
  if (s === "forestlygames") return "FG";
  return slug.length <= 4 ? slug.toUpperCase() : slug.slice(0, 3).toUpperCase();
}

/** Normalize Date or ISO string (e.g. after `unstable_cache` round-trip) to full ISO timestamp. */
export function toIsoTimestamp(value: Date | string | null | undefined): string {
  if (value == null || value === "") return "";
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  const d = new Date(value as string | number);
  return Number.isFinite(d.getTime()) ? d.toISOString() : "";
}

/** Human-readable date + time for activity log entries. */
export function formatAdminDateTime(value: string | null | undefined): string {
  if (value == null || value === "") return "—";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

/** Human-readable date for admin tables (Postgres `date` or ISO day string). */
export function formatAdminDate(value: string | null | undefined): string {
  if (value == null || value === "") return "—";
  const d = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

/**
 * Primary display string for `person_label` (person · slot, open role slot only, or budget line).
 */
export function formatCommitmentPersonLabel(raw: string): string {
  return parseCommitmentPersonSlot(raw).displayPrimary;
}

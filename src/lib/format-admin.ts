import { parseCommitmentPersonSlot } from "@/lib/commitment-person-slot";

/** Compact studio label for tight table columns (full name stays in tooltips). */
export function studioShorthandFromSlug(slug: string): string {
  const s = slug.toLowerCase();
  if (s === "gmg") return "PartnerStudio";
  if (s === "forestlygames") return "FG";
  return slug.length <= 4 ? slug.toUpperCase() : slug.slice(0, 3).toUpperCase();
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

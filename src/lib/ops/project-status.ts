export const PROJECT_STATUSES = [
  "Planning",
  "Active",
  "Testing",
  "Released",
  "Paused",
  "Cancelled",
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_PRIORITIES = ["low", "normal", "high"] as const;

export type ProjectPriority = (typeof PROJECT_PRIORITIES)[number];

export const PROJECT_TABS = ["overview", "commitments", "payments", "notes", "settings"] as const;

export type ProjectTab = (typeof PROJECT_TABS)[number];

export function parseProjectTab(raw: string | null | undefined): ProjectTab {
  const key = (raw ?? "overview").trim().toLowerCase();
  return (PROJECT_TABS as readonly string[]).includes(key) ? (key as ProjectTab) : "overview";
}

export function parseProjectPriority(raw: string): ProjectPriority {
  const key = raw.trim().toLowerCase();
  return (PROJECT_PRIORITIES as readonly string[]).includes(key) ? (key as ProjectPriority) : "normal";
}

export function projectStatusSortKey(status: string): number {
  const u = status.trim().toLowerCase();
  if (u === "active") return 0;
  if (u === "planning") return 1;
  if (u === "testing") return 2;
  if (u === "released") return 3;
  if (u === "paused") return 4;
  if (u === "cancelled") return 5;
  return 6;
}

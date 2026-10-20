export const PROJECT_STATUSES = [
  "Planning",
  "Active",
  "Updating",
  "Paused",
  "Released",
  "Cancelled",
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const ACTIVE_PROJECT_STATUSES = ["Active", "Updating"] as const;
export type ProjectWorkTab = "active" | "planning" | "paused" | "released" | "cancelled" | "all";
export const PROJECT_WORK_VIEWS: Array<{id:ProjectWorkTab;label:string}>= [{id:"active",label:"🛠️ Active"},{id:"planning",label:"📋 Planning"},{id:"paused",label:"⏸️ Paused"},{id:"released",label:"🚀 Released"},{id:"cancelled",label:"🗄️ Cancelled"},{id:"all",label:"All games"}];
export function parseProjectWorkTab(raw?:string):ProjectWorkTab{return PROJECT_WORK_VIEWS.some(v=>v.id===raw)?raw as ProjectWorkTab:"active";}
export function projectWorkTab(status: string, archived = false): Exclude<ProjectWorkTab,"all"> {
  if (archived) return "cancelled";
  const key=status.trim().toLowerCase();
  if(key==="active"||key==="updating")return "active";
  if(key==="paused"||key==="released"||key==="cancelled")return key;
  return "planning";
}
export function isActiveProject(status:string){return projectWorkTab(status)==="active";}
export function isReleasedProject(status:string){return ["released","updating"].includes(status.trim().toLowerCase());}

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
  const index = PROJECT_STATUSES.findIndex(value => value.toLowerCase() === status.trim().toLowerCase());
  return index < 0 ? PROJECT_STATUSES.length : index;
}

import Link from "next/link";

import { projectStatusSortKey as opsProjectStatusSortKey } from "@/lib/ops/project-status";
import { projectStatusLabel } from "@/lib/ops/ui-display";

function hslFromProjectId(id: string): { h: number; s: number; lBorder: number; lBg: number; lText: number } {
  let x = 0;
  for (let i = 0; i < id.length; i++) x = (x * 31 + id.charCodeAt(i)) >>> 0;
  const h = x % 360;
  return { h, s: 48, lBorder: 42, lBg: 18, lText: 88 };
}

type ProjectPillProps = {
  projectId: string;
  name: string;
  href: string;
  title?: string;
  className?: string;
};

/** Distinct pill color per project (stable from id), same visual language as `StudioBadge`. */
export function ProjectPill({ projectId, name, href, title, className = "" }: ProjectPillProps) {
  const { h, s, lBorder, lBg, lText } = hslFromProjectId(projectId);
  const style = {
    borderColor: `hsl(${h} ${s}% ${lBorder}% / 0.55)`,
    backgroundColor: `hsl(${h} ${Math.min(55, s + 5)}% ${lBg}% / 0.85)`,
    color: `hsl(${h} 35% ${lText}%)`,
  } as const;

  return (
    <Link
      href={href}
      title={title}
      className={`inline-flex max-w-full rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${className}`}
    >
      <span
        className="inline-flex max-w-full truncate rounded-md border px-2 py-0.5 text-xs font-medium"
        style={style}
        title={name}
      >
        {name}
      </span>
    </Link>
  );
}

const STATUS_STYLES: Record<string, string> = {
  planning: "border-violet-500/50 bg-violet-950/45 text-violet-100",
  active: "border-emerald-500/60 bg-emerald-950/55 text-emerald-100",
  updating: "border-lime-400/70 bg-lime-950/60 text-lime-100",
  testing: "border-amber-500/50 bg-amber-950/45 text-amber-100",
  released: "border-sky-500/50 bg-sky-950/50 text-sky-100",
  paused: "border-orange-600/45 bg-orange-950/35 text-orange-100",
  cancelled: "border-zinc-600 bg-zinc-900/90 text-zinc-400",
};

export function GameProjectStatusPill({ status }: { status: string }) {
  const key = status.trim().toLowerCase();
  const cls = STATUS_STYLES[key] ?? "border-zinc-600 bg-zinc-900 text-zinc-300";
  return (
    <span title={key==="updating"?"Released · ongoing updates":key==="released"?"Released · no ongoing work":undefined} className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide ${cls}`}>
      {projectStatusLabel(status)}
    </span>
  );
}

export function projectStatusSortKey(status: string): number {
  return opsProjectStatusSortKey(status);
}

export function projectRowToneClass(status: string, archived?: boolean): string {
  if (archived) return "border-l-[3px] border-l-zinc-700 bg-zinc-950/60 opacity-60";
  const u = status.trim().toLowerCase();
  if (u === "active") return "border-l-[3px] border-l-emerald-500 bg-emerald-950/20";
  if (u === "updating") return "border-l-[3px] border-l-lime-400 bg-lime-950/20";
  if (u === "planning") return "border-l-[3px] border-l-violet-600 bg-violet-950/15";
  if (u === "testing") return "border-l-[3px] border-l-amber-600 bg-amber-950/15";
  if (u === "released") return "border-l-[3px] border-l-sky-600 bg-sky-950/15";
  if (u === "paused") return "border-l-[3px] border-l-orange-600 bg-orange-950/10";
  if (u === "cancelled") return "border-l-[3px] border-l-zinc-600 bg-zinc-950/50 opacity-[0.82]";
  return "border-l-[3px] border-l-transparent";
}

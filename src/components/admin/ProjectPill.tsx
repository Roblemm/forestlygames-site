import Link from "next/link";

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
      prefetch={false}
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
  active: "border-emerald-500/60 bg-emerald-950/55 text-emerald-100",
  released: "border-sky-500/50 bg-sky-950/50 text-sky-100",
  cancelled: "border-zinc-600 bg-zinc-900/90 text-zinc-400",
};

export function GameProjectStatusPill({ status }: { status: string }) {
  const key = status.trim().toLowerCase();
  const cls = STATUS_STYLES[key] ?? "border-zinc-600 bg-zinc-900 text-zinc-300";
  return (
    <span className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cls}`}>
      {status.trim()}
    </span>
  );
}

export function projectStatusSortKey(status: string): number {
  const u = status.trim().toLowerCase();
  if (u === "active") return 0;
  if (u === "released") return 1;
  if (u === "cancelled") return 2;
  return 3;
}

export function projectRowToneClass(status: string): string {
  const u = status.trim().toLowerCase();
  if (u === "active") return "border-l-[3px] border-l-emerald-500 bg-emerald-950/20";
  if (u === "released") return "border-l-[3px] border-l-sky-600 bg-sky-950/15";
  if (u === "cancelled") return "border-l-[3px] border-l-zinc-600 bg-zinc-950/50 opacity-[0.82]";
  return "border-l-[3px] border-l-transparent";
}

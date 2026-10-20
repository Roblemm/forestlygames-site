import Link from "next/link";

type OpsStatCardProps = {
  emoji: string;
  title: string;
  value: string;
  hint?: string;
  href?: string;
  accent?: "default" | "attention" | "success" | "info";
};

const ACCENT_STYLES: Record<NonNullable<OpsStatCardProps["accent"]>, string> = {
  default: "from-zinc-400/14 to-transparent text-zinc-200 ring-zinc-200/10",
  attention: "from-amber-400/18 to-transparent text-amber-100 ring-amber-300/18",
  success: "from-emerald-400/18 to-transparent text-emerald-100 ring-emerald-300/18",
  info: "from-sky-400/18 to-transparent text-sky-100 ring-sky-300/18",
};

export function OpsStatCard({ emoji, title, value, hint, href, accent = "default" }: OpsStatCardProps) {
  const inner = (
    <div
      data-tone={accent==="attention"?"bills":accent==="info"?"plans":accent==="success"?"available":undefined} className={`hq-stat rounded-[24px] border border-white/8 bg-gradient-to-br ${ACCENT_STYLES[accent]} p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] ring-1 ${
        href ? "transition hover:border-white/14 hover:bg-white/[0.05]" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">{emoji}</p>
          <p className="mt-2 text-sm font-medium text-zinc-200">{title}</p>
        </div>
      </div>
      <p className="mt-5 text-3xl font-semibold tracking-tight text-white">{value}</p>
      {hint ? <details><summary>Details</summary><p>{hint}</p></details> : null}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block">
        {inner}
      </Link>
    );
  }
  return inner;
}

import Link from "next/link";

type OpsStatCardProps = {
  emoji: string;
  title: string;
  value: string;
  hint?: string;
  href?: string;
  accent?: "default" | "attention" | "success" | "info";
};

const ACCENT_BORDER: Record<NonNullable<OpsStatCardProps["accent"]>, string> = {
  default: "border-l-zinc-600",
  attention: "border-l-amber-500",
  success: "border-l-emerald-500",
  info: "border-l-sky-500",
};

export function OpsStatCard({ emoji, title, value, hint, href, accent = "default" }: OpsStatCardProps) {
  const inner = (
    <div
      className={`rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 border-l-4 ${ACCENT_BORDER[accent]} ${
        href ? "transition hover:border-zinc-700 hover:bg-zinc-900/70" : ""
      }`}
    >
      <p className="text-xs font-medium text-zinc-500">
        <span className="mr-1.5">{emoji}</span>
        {title}
      </p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{value}</p>
      {hint ? <p className="mt-1 text-xs text-zinc-500">{hint}</p> : null}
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

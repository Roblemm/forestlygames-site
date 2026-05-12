import Link from "next/link";

type StudioBadgeProps = {
  slug: string;
  name: string;
  /** Short text inside the pill (e.g. FG, PartnerStudio). Full `name` is used for hover/accessibility. */
  abbrev?: string;
  href?: string;
  className?: string;
};

export function StudioBadge({ slug, name, abbrev, href, className = "" }: StudioBadgeProps) {
  const gmg = slug === "gmg";
  const cls = gmg
    ? "border-rose-500/50 bg-rose-950/50 text-rose-100"
    : "border-emerald-500/45 bg-emerald-950/40 text-emerald-100";
  const label = abbrev ?? name;
  const title = abbrev ? name : undefined;
  const inner = (
    <span
      title={title}
      className={`inline-flex max-w-full items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cls} ${className}`}
    >
      {label}
    </span>
  );
  if (href) {
    return (
      <Link
        href={href}
        prefetch={false}
        title={title}
        className="inline-flex max-w-full rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
      >
        {inner}
      </Link>
    );
  }
  return inner;
}

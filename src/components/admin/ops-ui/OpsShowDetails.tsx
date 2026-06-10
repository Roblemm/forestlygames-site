import type { ReactNode } from "react";

type OpsShowDetailsProps = {
  summary: string;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
};

export function OpsShowDetails({ summary, children, defaultOpen = false, className = "" }: OpsShowDetailsProps) {
  return (
    <details className={`group rounded-xl border border-zinc-800 bg-zinc-950/30 ${className}`} open={defaultOpen}>
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-zinc-400 marker:hidden hover:text-zinc-200 [&::-webkit-details-marker]:hidden">
        <span className="text-zinc-600 group-open:hidden">+ </span>
        <span className="hidden text-zinc-600 group-open:inline">− </span>
        {summary}
      </summary>
      <div className="border-t border-zinc-800 px-4 pb-4 pt-3">{children}</div>
    </details>
  );
}

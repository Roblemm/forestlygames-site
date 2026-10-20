import type { ReactNode } from "react";

type OpsShowDetailsProps = {
  summary: string;
  tone?: "neutral" | "warning";
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
};

export function OpsShowDetails({ summary, children, defaultOpen = false, className = "", tone = "neutral" }: OpsShowDetailsProps) {
  return (
    <details className={`hq-disclosure group ${className}`} open={defaultOpen}>
      <summary className={`cursor-pointer list-none px-4 py-3 text-sm font-medium underline underline-offset-4 marker:hidden [&::-webkit-details-marker]:hidden ${tone === "warning" ? "text-amber-300 hover:text-amber-200" : "text-zinc-300 hover:text-white"}`}>
        <span className="text-zinc-600 group-open:hidden">+ </span>
        <span className="hidden text-zinc-600 group-open:inline">− </span>
        {summary}
      </summary>
      <div className="hq-disclosure-body">{children}</div>
    </details>
  );
}

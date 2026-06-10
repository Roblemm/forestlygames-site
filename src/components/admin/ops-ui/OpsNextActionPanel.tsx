"use client";

import type { NextActionItem } from "@/lib/ops/ui-display";
import { SECTION_TITLES } from "@/lib/ops/ui-copy";

type OpsNextActionPanelProps = {
  items: NextActionItem[];
  deadlineLine?: string | null;
  onCtaClick?: (index: number) => void;
};

export function OpsNextActionPanel({ items, deadlineLine, onCtaClick }: OpsNextActionPanelProps) {
  const hasIssues = items.some((i) => i.emoji === "⚠️" || i.emoji === "📅");

  return (
    <section
      className={`rounded-xl border p-4 ${
        hasIssues ? "border-amber-800/60 bg-amber-950/20" : "border-emerald-900/50 bg-emerald-950/15"
      }`}
    >
      <h2 className="text-sm font-semibold text-zinc-200">{SECTION_TITLES.nextAction}</h2>
      <ul className="mt-3 space-y-2">
        {items.map((item, i) => (
          <li key={`${item.message}-${i}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-zinc-200">
              <span className="mr-2">{item.emoji}</span>
              {item.message}
            </span>
            {item.ctaLabel ? (
              item.onCta ? (
                <button
                  type="button"
                  onClick={() => (item.onCta ? item.onCta() : onCtaClick?.(i))}
                  className="rounded-md border border-emerald-700/55 bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:border-emerald-500/70"
                >
                  {item.ctaLabel}
                </button>
              ) : item.ctaHref ? (
                <a
                  href={item.ctaHref}
                  className="rounded-md border border-emerald-700/55 bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:border-emerald-500/70"
                >
                  {item.ctaLabel}
                </a>
              ) : null
            ) : null}
          </li>
        ))}
        {deadlineLine ? (
          <li className="text-sm text-zinc-400">
            <span className="mr-2">🎯</span>
            {deadlineLine}
          </li>
        ) : null}
      </ul>
    </section>
  );
}

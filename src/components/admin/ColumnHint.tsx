"use client";

import type { ReactNode } from "react";

import type { FieldHelpKey } from "@/lib/budget/field-help";
import { FIELD_HELP } from "@/lib/budget/field-help";

type ColumnHintProps = {
  helpKey: FieldHelpKey;
  children: ReactNode;
  className?: string;
};

/**
 * Table header or label with a hover tooltip (CSS) plus native title for screen readers / touch fallback.
 */
export function ColumnHint({ helpKey, children, className = "" }: ColumnHintProps) {
  const text = FIELD_HELP[helpKey];
  return (
    <span title={text} className={`group relative inline-flex cursor-help items-center gap-1 ${className}`}>
      <span className="border-b border-dotted border-zinc-500/80">{children}</span>
      <span
        className="pointer-events-none absolute left-0 top-full z-30 mt-1.5 hidden min-w-[12rem] max-w-[20rem] rounded-lg border border-zinc-600/90 bg-zinc-900/98 px-2.5 py-2 text-left text-[11px] font-normal leading-snug text-zinc-200 shadow-xl ring-1 ring-black/40 sm:group-hover:block"
        role="tooltip"
      >
        {text}
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

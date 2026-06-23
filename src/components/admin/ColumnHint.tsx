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
 * Table header or label with a native browser tooltip.
 */
export function ColumnHint({ helpKey, children, className = "" }: ColumnHintProps) {
  const text = FIELD_HELP[helpKey];

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span>{children}</span>
      <span
        aria-label={`Help: ${text}`}
        className="inline-grid size-4 cursor-help place-items-center rounded-full border border-zinc-600/80 bg-zinc-950/80 text-[10px] font-semibold leading-none text-zinc-400 transition hover:border-zinc-400 hover:text-zinc-100 focus-visible:border-zinc-300 focus-visible:text-zinc-100 focus-visible:outline-none"
        tabIndex={0}
        title={text}
      >
        ?
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

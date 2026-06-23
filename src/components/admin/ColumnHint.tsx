"use client";

import { useId } from "react";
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
  const tooltipId = useId();

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span>{children}</span>
      <span className="group/hint relative inline-flex">
        <span
          aria-describedby={tooltipId}
          className="inline-grid size-4 cursor-help place-items-center rounded-full border border-zinc-600/80 bg-zinc-950/80 text-[10px] font-semibold leading-none text-zinc-400 transition hover:border-zinc-400 hover:text-zinc-100 focus-visible:border-zinc-300 focus-visible:text-zinc-100 focus-visible:outline-none"
          tabIndex={0}
          title={text}
        >
          ?
        </span>
        <span
          id={tooltipId}
          className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 hidden w-max min-w-[12rem] max-w-[20rem] -translate-x-1/2 rounded-lg border border-zinc-600/90 bg-zinc-950 px-2.5 py-2 text-left text-[11px] font-normal leading-snug text-zinc-200 shadow-xl shadow-black/40 ring-1 ring-black/50 group-hover/hint:block group-focus-within/hint:block"
          role="tooltip"
        >
          {text}
        </span>
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

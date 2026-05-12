/** Visible overdue callout (not color-only) for APPROVED / PLANNED lines past due. */
export function CommitmentOverdueNotice({ className }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border border-amber-600/55 bg-amber-950/45 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-100 ${className ?? ""}`}
      role="status"
      aria-label="Overdue: due date is in the past"
    >
      <svg className="h-3.5 w-3.5 shrink-0 text-amber-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
        <path
          fillRule="evenodd"
          d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.63-1.516 2.63H3.72c-1.347 0-2.189-1.463-1.515-2.63l6.28-10.875ZM11 13a1 1 0 1 0-2 0 1 1 0 0 0 2 0Zm-1-8a1 1 0 0 0-.993.883L9 6v4a1 1 0 0 0 1.993.117L11 10V6a1 1 0 0 0-1-1Z"
          clipRule="evenodd"
        />
      </svg>
      Overdue
    </span>
  );
}

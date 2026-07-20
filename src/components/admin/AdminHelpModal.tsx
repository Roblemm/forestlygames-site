"use client";

import { useCallback, useEffect, useState } from "react";

import { AdminModalPortal } from "@/components/admin/AdminModalPortal";

export function AdminHelpModal({ title, body }: { title: string; body: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-full border border-zinc-600 px-2.5 py-1 text-xs font-medium text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
        aria-label="Help"
      >
        ?
      </button>
      {open ? (
        <AdminModalPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
            role="presentation"
            onClick={close}
          >
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[min(80vh,28rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">{title}</h2>
              <button
                type="button"
                onClick={close}
                className="rounded-lg border border-zinc-700 px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
              >
                Close
              </button>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-400">{body}</p>
          </div>
          </div>
        </AdminModalPortal>
      ) : null}
    </>
  );
}

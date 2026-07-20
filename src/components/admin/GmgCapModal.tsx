"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { updateGmgCapAction } from "@/app/admin/actions/settings";
import { AdminModalPortal } from "@/components/admin/AdminModalPortal";

export function GmgCapModal({ defaultCap }: { defaultCap: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    try {
      const fd = new FormData(e.currentTarget);
      await updateGmgCapAction(fd);
      setOpen(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
      >
        Adjust cap
      </button>
      {open ? (
        <AdminModalPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
            role="presentation"
            onClick={() => setOpen(false)}
          >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-4 text-lg font-semibold text-white">PartnerStudio budget cap</h2>
            <form onSubmit={onSubmit} className="space-y-4">
              <label className="flex flex-col gap-1 text-sm text-zinc-400">
                Cap (USD)
                <input name="cap" type="text" defaultValue={defaultCap} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-zinc-100" />
              </label>
              <div className="flex gap-2">
                <button type="submit" disabled={pending} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
                  {pending ? "Saving…" : "Save"}
                </button>
                <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-zinc-600 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">
                  Cancel
                </button>
              </div>
            </form>
          </div>
          </div>
        </AdminModalPortal>
      ) : null}
    </>
  );
}

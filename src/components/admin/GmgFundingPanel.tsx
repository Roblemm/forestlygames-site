"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { saveGmgFundingAction } from "@/app/admin/actions/funding";
import type { GmgFunding } from "@/lib/budget/funding";
import { formatUsd } from "@/lib/format-money";
import { AdminModalPortal } from "./AdminModalPortal";

export function GmgFundingPanel({ funding, variant = "settings" }: { funding: GmgFunding; variant?: "settings" | "dashboard" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !pending) setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open, pending]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true); setError(null);
    try {
      const result = await saveGmgFundingAction(new FormData(event.currentTarget));
      if (!result.ok) { setError(result.error); return; }
      setOpen(false); router.refresh();
    } catch { setError("Could not save. Reload to check the latest amounts before trying again."); }
    finally { setPending(false); }
  }
  const inputClass = "w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100";
  return <>
    <div className={variant === "dashboard" ? "h-full" : "mb-6 grid gap-3 sm:grid-cols-2"}>
      {variant === "settings" && <section className="rounded-xl border border-zinc-700 bg-zinc-950/30 p-5" aria-label="Total funded budget">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Accounting baseline · Includes past spending</h3>
        <p className="mt-3 text-3xl font-semibold tabular-nums text-white">{funding.fundingReceivedTotal === null ? "Needs confirmation" : formatUsd(Number(funding.fundingReceivedTotal))}</p>
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">Includes recorded spending and the funds available for PartnerStudio. Unpaid promises are excluded.</p>
        {funding.fundingReceivedTotal === null && <p className="mt-2 text-xs leading-relaxed text-amber-200">Confirm the cash available to PartnerStudio in Bluevine to replace the historical budget total. The recent $3,000 was received in full.</p>}
        <button type="button" onClick={() => {setError(null);setOpen(true);}} className="mt-4 text-sm text-emerald-200 underline underline-offset-4">Update funded budget</button>
      </section>}
      <section className="h-full rounded-xl border border-zinc-700 bg-zinc-950/30 p-5 sm:p-7" aria-label="Coffee promise to pay">
        <h3 className="text-sm font-medium text-zinc-300">Coffee still needs to send</h3>
        <p className="mt-3 text-3xl font-semibold tabular-nums text-amber-200">{formatUsd(Number(funding.outstandingAmount))}</p>
        <p className="mt-3 text-sm font-medium text-amber-200">Not available to spend yet.</p>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">Separate carry-forward from the Coffee agreement. Only received money counts toward available funds.</p>
        <button type="button" onClick={() => {setError(null);setOpen(true);}} className="mt-4 text-sm text-amber-200 underline underline-offset-4">Update Coffee promise</button>
        {variant === "settings" && <p className="mt-3 text-xs text-zinc-400">{formatUsd(Number(funding.receivedAmount))} received of {formatUsd(Number(funding.promisedAmount))}</p>}
        {variant === "settings" && funding.notes && <details className="mt-3 text-xs text-zinc-400"><summary className="cursor-pointer">Notes</summary><p className="mt-2 whitespace-pre-wrap leading-relaxed">{funding.notes}</p></details>}
      </section>
    </div>
    {open && <AdminModalPortal><div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]" onClick={() => {if(!pending)setOpen(false);}}>
      <div role="dialog" aria-modal="true" aria-labelledby="gmg-funding-title" className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl" onClick={event => event.stopPropagation()}>
        <h2 id="gmg-funding-title" className="text-lg font-semibold text-white">PartnerStudio funding & Coffee promise</h2>
        <form onSubmit={save} className="mt-5 space-y-4">
          <input type="hidden" name="expectedRevision" value={funding.revision ?? ""}/>
          <label className="block text-sm text-zinc-300">Total funded budget (USD)<input name="fundingReceivedTotal" inputMode="decimal" defaultValue={funding.fundingReceivedTotal ?? ""} placeholder="Unknown — leave blank" className={`mt-1 ${inputClass}`}/><span className="mt-2 block text-xs leading-relaxed text-zinc-400">Includes money already spent. For a cash-aligned baseline, use recorded PartnerStudio spending plus cash available to PartnerStudio. Add new funding only after it arrives; exclude unpaid promises.</span></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm text-zinc-300">Coffee promise (USD)<input required name="promisedAmount" inputMode="decimal" defaultValue={funding.promisedAmount} className={`mt-1 ${inputClass}`}/></label>
            <label className="block text-sm text-zinc-300">Received against promise (USD)<input required name="receivedAmount" inputMode="decimal" defaultValue={funding.receivedAmount} className={`mt-1 ${inputClass}`}/></label>
          </div>
          <p className="text-xs leading-relaxed text-zinc-400">When money arrives, update both the received portion of the promise and cumulative funding above. Saving this form records amounts; it does not create a bank transaction.</p>
          <label className="block text-sm text-zinc-300">Notes / receipt reference<textarea name="notes" defaultValue={funding.notes} rows={3} maxLength={4000} className={`mt-1 ${inputClass}`}/></label>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="flex gap-3"><button disabled={pending} type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">{pending ? "Saving…" : "Save funding"}</button><button disabled={pending} type="button" onClick={() => setOpen(false)} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300">Cancel</button></div>
        </form>
      </div>
    </div></AdminModalPortal>}
  </>;
}

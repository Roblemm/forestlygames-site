"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { saveGmgFundingAction } from "@/app/admin/actions/funding";
import type { GmgFunding, PromiseFundingItem } from "@/lib/budget/funding";
import { buildCoffeeFundingStatement } from "@/lib/budget/funding-statement";
import { cents } from "@/lib/budget/money";
import { formatUsd } from "@/lib/format-money";
import { AdminModalPortal } from "./AdminModalPortal";

export function GmgFundingPanel({ funding, variant = "settings" }: { funding: GmgFunding; variant?: "settings" | "dashboard" | "budget-summary" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items,setItems]=useState<PromiseFundingItem[]>(funding.promiseItems);
  function edit(){setItems(funding.promiseItems.map(item=>({...item})));setError(null);setOpen(true);}
  function changeItem(id:string,patch:Partial<PromiseFundingItem>){setItems(rows=>rows.map(row=>row.id===id?{...row,...patch}:row));}
  function downloadStatement(){
    const today=new Date();
    const dateLabel=new Intl.DateTimeFormat("en-US",{dateStyle:"long",timeZone:"America/Indiana/Indianapolis"}).format(today);
    const fileDate=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"America/Indiana/Indianapolis"}).format(today);
    const url=URL.createObjectURL(new Blob([buildCoffeeFundingStatement(funding,dateLabel)],{type:"text/markdown;charset=utf-8"}));
    const link=document.createElement("a");link.href=url;link.download=`coffee-funding-breakdown-${fileDate}.md`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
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
    <div className={variant === "dashboard" ? "h-full" : variant === "budget-summary" ? "" : "mb-6 grid gap-3 sm:grid-cols-2"}>
      {variant === "budget-summary" && <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-700 bg-zinc-950/30 px-5 py-4" aria-label="Total funded budget">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1"><h3 className="text-sm font-medium text-zinc-300">Total funded budget</h3><p className="text-2xl font-semibold tabular-nums text-white">{funding.fundingReceivedTotal === null ? "Needs confirmation" : formatUsd(Number(funding.fundingReceivedTotal))}</p></div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">Funding received, including money already spent. Excludes Coffee’s unpaid promise.</p>
        </div>
        <button type="button" onClick={edit} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm font-medium text-zinc-100 hover:border-emerald-300 hover:text-emerald-200">Edit total budget</button>
      </section>}
      {variant === "settings" && <section className="rounded-xl border border-zinc-700 bg-zinc-950/30 p-5" aria-label="Total funded budget">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">Accounting baseline · Includes past spending</h3>
        <p className="mt-3 text-3xl font-semibold tabular-nums text-white">{funding.fundingReceivedTotal === null ? "Needs confirmation" : formatUsd(Number(funding.fundingReceivedTotal))}</p>
        <p className="mt-3 text-sm leading-relaxed text-zinc-300">Includes recorded spending and the funds available for PartnerStudio. Unpaid promises are excluded.</p>
        {funding.fundingReceivedTotal === null && <p className="mt-2 text-xs leading-relaxed text-amber-200">Confirm the cash available to PartnerStudio in Bluevine to replace the historical budget total. The recent $3,000 was received in full.</p>}
        <button type="button" onClick={edit} className="mt-4 text-sm text-emerald-200 underline underline-offset-4">Update funded budget</button>
      </section>}
      {variant !== "budget-summary" && <section className="h-full rounded-xl border border-zinc-700 bg-zinc-950/30 p-5 sm:p-7" aria-label="Coffee promise to pay">
        <h3 className="text-sm font-medium text-zinc-300">Coffee still needs to send</h3>
        <p className="mt-3 text-3xl font-semibold tabular-nums text-amber-200">{formatUsd(Number(funding.outstandingAmount))}</p>
        <p className="mt-3 text-sm font-medium text-amber-200">Not available to spend yet.</p>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">Only received money counts toward available funds.</p>
        <dl className="mt-4 space-y-3 border-t border-zinc-800 pt-4 text-sm" aria-label="What Coffee owes">{funding.promiseItems.map(item=><div key={item.id}><div className="flex flex-wrap justify-between gap-2"><dt className="text-zinc-300">{item.label}</dt><dd className="font-medium tabular-nums text-zinc-100">{formatUsd((cents(item.promisedAmount)-cents(item.receivedAmount))/100)}</dd></div>{Number(item.receivedAmount)>0&&<p className="mt-1 text-xs text-zinc-500">{formatUsd(Number(item.receivedAmount))} received of {formatUsd(Number(item.promisedAmount))}</p>}{item.notes&&<details className="mt-1 text-xs text-zinc-400"><summary className="cursor-pointer">What this covers</summary><p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed">{item.notes}</p></details>}</div>)}</dl>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2"><button type="button" onClick={edit} className="text-sm text-amber-200 underline underline-offset-4">Update Coffee promise</button><button type="button" onClick={downloadStatement} className="text-xs text-zinc-300 underline underline-offset-4">Download breakdown</button></div>
        {variant === "settings" && <p className="mt-3 text-xs text-zinc-400">{formatUsd(Number(funding.receivedAmount))} received of {formatUsd(Number(funding.promisedAmount))}</p>}
        {variant === "settings" && funding.notes && <details className="mt-3 text-xs text-zinc-400"><summary className="cursor-pointer">Notes</summary><p className="mt-2 whitespace-pre-wrap leading-relaxed">{funding.notes}</p></details>}
      </section>}
    </div>
    {open && <AdminModalPortal><div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]" onClick={() => {if(!pending)setOpen(false);}}>
      <div role="dialog" aria-modal="true" aria-labelledby="gmg-funding-title" className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl" onClick={event => event.stopPropagation()}>
        <h2 id="gmg-funding-title" className="text-lg font-semibold text-white">PartnerStudio funding & Coffee promise</h2>
        <form onSubmit={save} className="mt-5 space-y-4">
          <input type="hidden" name="expectedRevision" value={funding.revision ?? ""}/>
          <input type="hidden" name="promiseItems" value={JSON.stringify(items)}/>
          <label className="block text-sm text-zinc-300">Total funded budget (USD)<input name="fundingReceivedTotal" inputMode="decimal" defaultValue={funding.fundingReceivedTotal ?? ""} placeholder="Unknown — leave blank" className={`mt-1 ${inputClass}`}/><span className="mt-2 block text-xs leading-relaxed text-zinc-400">Includes money already spent. For a cash-aligned baseline, use recorded PartnerStudio spending plus cash available to PartnerStudio. Add new funding only after it arrives; exclude unpaid promises.</span></label>
          <fieldset disabled={pending} className="space-y-4"><legend className="mb-3 text-sm font-medium text-white">Coffee funding categories</legend>{items.map((item,index)=><div key={item.id} className="space-y-3 rounded-xl border border-zinc-800 p-3"><label className="block text-sm text-zinc-300">Category {index+1}<input required maxLength={120} value={item.label} onChange={event=>changeItem(item.id,{label:event.target.value})} className={`mt-1 ${inputClass}`}/></label><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm text-zinc-300">Promised (USD)<input required inputMode="decimal" value={item.promisedAmount} onChange={event=>changeItem(item.id,{promisedAmount:event.target.value})} className={`mt-1 ${inputClass}`}/></label><label className="block text-sm text-zinc-300">Received (USD)<input required inputMode="decimal" value={item.receivedAmount} onChange={event=>changeItem(item.id,{receivedAmount:event.target.value})} className={`mt-1 ${inputClass}`}/></label></div><label className="block text-sm text-zinc-300">Explanation / source<textarea rows={3} maxLength={2000} value={item.notes} onChange={event=>changeItem(item.id,{notes:event.target.value})} className={`mt-1 ${inputClass}`}/></label><button disabled={items.length===1||Number(item.receivedAmount)>0} type="button" onClick={()=>setItems(rows=>rows.filter(row=>row.id!==item.id))} className="text-xs text-zinc-400 underline disabled:opacity-30">Remove category</button></div>)}<button type="button" disabled={items.length>=20} onClick={()=>setItems(rows=>[...rows,{id:crypto.randomUUID(),label:"",promisedAmount:"0.00",receivedAmount:"0.00",notes:""}])} className="text-sm text-emerald-200 underline underline-offset-4 disabled:opacity-30">Add category</button></fieldset>
          <p className="text-xs leading-relaxed text-zinc-400">When money arrives, update both the received portion of the promise and cumulative funding above. Saving this form records amounts; it does not create a bank transaction.</p>
          <label className="block text-sm text-zinc-300">Notes / receipt reference<textarea name="notes" defaultValue={funding.notes} rows={3} maxLength={4000} className={`mt-1 ${inputClass}`}/></label>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="flex gap-3"><button disabled={pending} type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50">{pending ? "Saving…" : "Save funding"}</button><button disabled={pending} type="button" onClick={() => setOpen(false)} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300">Cancel</button></div>
        </form>
      </div>
    </div></AdminModalPortal>}
  </>;
}

"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {FinanceDialog} from "./FinanceDialog";
import {FinanceTruboo} from "./FinanceTruboo";
import {FinanceIcon} from "./FinanceIcon";
import {paymentActionHref} from "./FinanceAttention";
import {formatNativeMoney} from "@/lib/format-money";
export type PaymentChoice={id:string;projectId:string;projectName:string;personLabel:string;remaining:number;currency:string;studioName:string};
export function FinancePageHeader({bills=[],preview=false}:{owed?:number;overdue?:number;reviews?:number;bills?:PaymentChoice[];preview?:boolean}){
 const router=useRouter(),[open,setOpen]=useState(false),[selected,setSelected]=useState("");
 return <><header className="finance-page-header"><div className="finance-header-copy"><p className="finance-eyebrow">Finances</p><h1>Money overview<span className="finance-title-spark" aria-hidden="true">✦</span></h1><p>Know what you can spend and what needs action.</p></div><div className="finance-header-mascot"><FinanceTruboo/></div><div className="finance-primary-action"><span>USD</span><div><button className="finance-button finance-button-primary" type="button" onClick={()=>setOpen(true)}><FinanceIcon name="plus"/>Record a payment</button><small>Log money already paid.</small></div></div></header>{open&&<FinanceDialog title="Record a payment" onClose={()=>setOpen(false)}><form className="finance-form" onSubmit={event=>{event.preventDefault();const row=bills.find(b=>b.id===selected);if(row&&!preview)router.push(paymentActionHref(row));}}><p className="finance-muted">Choose the bill you already paid. You’ll enter the amount, payment date, and source on the next screen.</p>{bills.length?<><label>Bill or agreement<select required data-autofocus value={selected} onChange={event=>setSelected(event.target.value)}><option value="">Choose a bill…</option>{bills.map(bill=><option key={bill.id} value={bill.id}>{bill.personLabel} · {bill.projectName} · {bill.studioName} · {formatNativeMoney(bill.remaining,bill.currency)} remaining</option>)}</select></label><div className="finance-form-actions"><button type="submit" disabled={!selected||preview} className="finance-button finance-button-primary">Continue to payment</button><button type="button" className="finance-button finance-button-secondary" onClick={()=>setOpen(false)}>Cancel</button></div></>:<p>No approved unpaid bills are currently available to record a payment against.</p>}</form></FinanceDialog>}</>;
}

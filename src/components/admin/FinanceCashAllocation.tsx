"use client";
import {useId,useState} from "react";
import Link from "next/link";
import {formatUsd} from "@/lib/format-money";
import {formatAdminDate} from "@/lib/format-admin";
import {cashHealth} from "@/lib/budget/cash-health";
import {FinanceDialog} from "./FinanceDialog";
import {FinanceIcon} from "./FinanceIcon";

export function FinanceCashAllocation({cash,owed,reserved,available,unknown,bankStatementDate}:{cash:number;owed:number;reserved:number;available:number;unknown:boolean;bankStatementDate?:string|null}){
 const [opened,setOpened]=useState<string|null>(null),[active,setActive]=useState<string|null>(null),id=useId().replaceAll(":","");
 const health=cashHealth(cash,available,unknown),normal=!unknown&&cash>0&&available>=0,shortfall=!unknown&&available<0;
 const parts=[
  {id:"bills",label:"Bills",icon:"agreements",amount:owed,color:"#f58177",detail:"Approved bills still to pay. This money is already committed.",action:"Review bills",href:"/admin/commitments"},
  {id:"plans",label:"Reserved",icon:"lock",amount:reserved,color:"#af8de9",detail:"Set aside for planned costs and unspent game budgets. This money is still in the account.",action:"View budgets & plans",href:"#budget-details"},
  {id:"left",label:shortfall?"Shortfall":"Left",icon:"wallet",amount:Math.abs(available),color:shortfall?"#ed6477":"#cdf065",detail:shortfall?"Existing bills and plans exceed recorded cash. Coffee’s unreceived funding is excluded.":"Cash left after unpaid bills and reserved plans. Coffee’s unreceived funding is excluded.",action:"Check bank records",href:"/admin/reconciliation"},
 ];
 const chosen=parts.find(part=>part.id===opened);
 let start=280;
 function openBudgets(){setOpened(null);const el=document.getElementById("budget-details");if(el instanceof HTMLDetailsElement){el.open=true;requestAnimationFrame(()=>el.querySelector("summary")?.focus());}}
 return <section className={`finance-money-flow health-${health.level}`} aria-label="Money flow" data-cash-health={health.level}>
  <button type="button" className={`finance-flow-status status-${health.level}`} onClick={()=>setOpened("status")}>{health.icon} {health.label}</button>
  <div className="finance-flow-source"><FinanceIcon name="wallet"/><h2 id={`${id}-cash-label`}>Cash in records</h2><button type="button" className="finance-flow-cash" id={`${id}-cash-amount`} aria-labelledby={`${id}-cash-label ${id}-cash-amount`} title="Cash details" onClick={()=>setOpened("cash")}>{unknown?"Unconfirmed":formatUsd(cash)}</button><button type="button" className="finance-bank-pill" onClick={()=>setOpened("bank")}><FinanceIcon name="alert"/>Bank check needed</button></div>
  <div className="finance-flow-ribbons" aria-hidden="true">{normal&&<svg viewBox="0 0 1000 210" preserveAspectRatio="none"><defs>{parts.map(part=><linearGradient id={`${id}-${part.id}`} key={part.id} x1="0" y1="0" x2="0" y2="1"><stop stopColor={part.color} stopOpacity=".72"/><stop offset="1" stopColor={part.color}/></linearGradient>)}</defs>{parts.map((part,index)=>{const width=part.amount/cash*440,left=start;start+=width;const center=[166.67,500,833.33][index],end=center-width/2;return <path key={part.id} d={`M ${left} 0 C ${left} 95 ${end} 110 ${end} 210 L ${end+width} 210 C ${end+width} 110 ${left+width} 95 ${left+width} 0 Z`} fill={`url(#${id}-${part.id})`} opacity={active&&active!==part.id?0.55:1}/>;})}</svg>}</div>
  <div className="finance-flow-destinations">{parts.map(part=><button type="button" key={part.id} className={`finance-flow-node node-${part.id}${part.id==="left"&&shortfall?" node-shortfall":""}`} onMouseEnter={()=>setActive(part.id)} onMouseLeave={()=>setActive(null)} onFocus={()=>setActive(part.id)} onBlur={()=>setActive(null)} onClick={()=>setOpened(part.id)} title={`${part.label} details`}><FinanceIcon name={part.icon}/><span>{part.label}</span><strong>{unknown&&part.id==="left"?"Unconfirmed":formatUsd(part.amount)}</strong><span className="finance-node-arrow" aria-hidden="true">↗</span></button>)}</div>
  {opened&&<FinanceDialog title={chosen?.label??(opened==="status"?health.label:opened==="bank"?"Bank check":"Cash in records")} onClose={()=>setOpened(null)}>
   {chosen?<><p className="finance-flow-detail-amount">{unknown&&chosen.id==="left"?"Unconfirmed":formatUsd(chosen.amount)}</p><p>{chosen.detail}</p><Link className="finance-button finance-button-primary" href={chosen.href} onClick={chosen.id==="plans"?openBudgets:undefined}>{chosen.action}</Link></>:opened==="status"?<><p>{unknown?"Confirm received funding before treating any balance as spendable.":shortfall?"Existing bills and plans are not fully covered by recorded cash.":health.level==="tight"?"The free cash buffer is 10% or less of recorded cash. Review cash before adding commitments.":"Recorded cash covers existing bills and reserved plans."}</p><p className="finance-muted">This is a warning based on records. It does not pause spending or verify the bank balance.</p><Link className="finance-button finance-button-primary" href="/admin/reconciliation">Check bank records</Link></>:<><p>{opened==="bank"?`${bankStatementDate?"Last recorded Bluevine snapshot: "+formatAdminDate(bankStatementDate)+".":"No Bluevine snapshot recorded."} The bank is not connected; a snapshot does not confirm today’s balance.`:"Funding received less recorded payments. Missing or unrecorded transactions can make this differ from the bank."}</p><Link className="finance-button finance-button-primary" href="/admin/reconciliation">Compare with Bluevine</Link></>}
  </FinanceDialog>}
 </section>;
}

"use client";
import {useId,useState,type CSSProperties} from 'react';
import {wholeBudget,type BudgetDestination} from '@/lib/budget/whole-budget';
import type {FlowBreakdown} from '@/lib/budget/flow-breakdown';
import {formatUsd} from '@/lib/format-money';
import {FinanceExpenseBreakdown} from './FinanceExpenseBreakdown';
import {FinanceIcon} from './FinanceIcon';
import {FinanceActualCostFlow} from './FinanceActualCostFlow';
const parts=[{key:'paid',label:'Paid',color:'#69b8b0'},{key:'bills',label:'Bills',color:'#ff9388'},{key:'reserved',label:'Reserved',color:'#b49be9'},{key:'scheduled',label:'Scheduled',color:'#f6c66e'}] as const;
function projectPaint(g:BudgetDestination&{left?:boolean}){
 if(g.left)return '#d9f575';
 let offset=0;const stops=parts.filter(p=>g[p.key]>0).map(p=>{const start=offset;offset+=g[p.key]/g.amount*100;return `${p.color} ${start}% ${offset}%`;});
 return `linear-gradient(90deg,${stops.join(',')})`;
}
export function FinanceWholeBudgetFlow({funded,breakdown}:{funded:number|null;breakdown?:FlowBreakdown}){
 const [view,setView]=useState<'budget'|'actual'>('budget');
 return <div className="finance-cost-browser"><div className="finance-cost-tabs" role="group" aria-label="Budget or actual costs"><button type="button" aria-pressed={view==='budget'} onClick={()=>setView('budget')}>🧭 Budget allocations</button><button type="button" aria-pressed={view==='actual'} onClick={()=>setView('actual')}>📣 Actual costs + ads</button></div>{view==='actual'&&breakdown?<FinanceActualCostFlow breakdown={breakdown}/>:<FundedBudgetFlow funded={funded} breakdown={breakdown}/>}</div>;
}
function FundedBudgetFlow({funded,breakdown}:{funded:number|null;breakdown?:FlowBreakdown}){
 const id=useId(),[selected,setSelected]=useState<string|null>(null),[active,setActive]=useState<string|null>(null);
 if(funded===null||!breakdown?.paid)return <p className="finance-muted">Budget history unavailable.</p>;
 const model=wholeBudget(funded,breakdown),percent=(value:number)=>funded>0?value/funded*100:0,denominator=Math.max(model.funded,model.allocated,1),share=(value:number)=>funded>0?percent(value).toFixed(1)+"%":"Percentage unavailable";
 const destinations:Array<BudgetDestination&{left?:boolean}>=[...model.groups,...model.left>0?[{id:'unallocated',name:'Left unallocated',amount:model.left,paid:0,bills:0,reserved:0,scheduled:0,rows:[],left:true}]:[]];
 return <section className="finance-whole-budget" aria-label="PartnerStudio whole budget flow"><header><div><span>🧭 Allocated / funded</span><h3>{formatUsd(model.allocated)} <small>/ {formatUsd(model.funded)} funded</small></h3></div>{model.shortfall>0&&<span className="finance-whole-shortfall">{formatUsd(model.shortfall)} over funded</span>}</header>
 <div className="finance-whole-key" aria-label="Flow colors">{parts.map(p=><span key={p.key}><i style={{background:p.color}}/>{p.label}</span>)}<span><i style={{background:'#d9f575'}}/>Left</span></div>
 <div className="finance-whole-strip" aria-label="Budget by project">{destinations.map(g=><button type="button" key={g.id} aria-label={`${g.name}: ${formatUsd(g.amount)}, ${share(g.amount)} of funded budget`} title={`${g.name} · ${formatUsd(g.amount)} · ${share(g.amount)}`} style={{width:g.amount/denominator*100+'%',background:projectPaint(g)}} data-active={active===g.id} onMouseEnter={()=>setActive(g.id)} onMouseLeave={()=>setActive(null)} onFocus={()=>setActive(g.id)} onBlur={()=>setActive(null)} onClick={()=>{setSelected(g.id);document.getElementById(`${id}-${g.id}`)?.scrollIntoView({block:'nearest',behavior:'smooth'});}}/> )}</div>
 <div className="finance-whole-destinations">{destinations.map(g=>{const open=selected===g.id;return <div key={g.id} id={`${id}-${g.id}`} className={`finance-whole-destination${g.left?' is-left':''}`} data-active={active===g.id||open} style={{'--branch-width':Math.max(2,Math.min(28,percent(g.amount)*1.25)),'--branch-color':g.left?'#bfdc6f':[...parts].sort((a,b)=>g[b.key]-g[a.key])[0].color} as CSSProperties}>
  <svg className="finance-whole-branch" viewBox="0 0 72 72" aria-hidden="true"><path className="branch-track" d="M18 0V20Q18 36 37 36H70"/><path className="branch-motion" d="M18 0V20Q18 36 37 36H70"/></svg>
  <button type="button" className="finance-whole-project" aria-expanded={open} aria-controls={`${id}-${g.id}-detail`} title={`${share(g.amount)} of total funded budget`} onMouseEnter={()=>setActive(g.id)} onMouseLeave={()=>setActive(null)} onFocus={()=>setActive(g.id)} onBlur={()=>setActive(null)} onClick={()=>setSelected(open?null:g.id)}><span className="finance-whole-project-name">{g.left?'💰':'🎮'} {g.name}</span><span className="finance-whole-share">{funded>0?share(g.amount):"—"}</span><strong>{formatUsd(g.amount)}</strong><FinanceIcon name="chevron"/><span className="finance-whole-project-meter" aria-hidden="true">{g.left?<i style={{width:'100%',background:'#d9f575'}}/>:parts.filter(p=>g[p.key]>0).map(p=><i key={p.key} style={{width:g[p.key]/g.amount*100+'%',background:p.color}}/>)}</span></button>
  {open&&<div className="finance-whole-project-detail" id={`${id}-${g.id}-detail`}><div className="finance-whole-split">{g.left?<span>Available after bills & plans</span>:parts.filter(p=>g[p.key]>0).map(p=><span key={p.key}><i style={{background:p.color}}/>{p.label}<strong>{formatUsd(g[p.key])}</strong></span>)}</div>{!g.left&&<FinanceExpenseBreakdown rows={g.rows} showPortion/>}</div>}
 </div>;})}</div></section>;
}

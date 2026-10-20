import {fundingEvidence} from '@/lib/budget/funding-evidence';
import {formatUsd} from '@/lib/format-money';
export function FinanceEvidence({text,label='Saved evidence'}:{text:string;label?:string}){
 const evidence=fundingEvidence(text);
 return <div className="finance-evidence">{evidence.items.length>0&&<div className="finance-evidence-pills">{evidence.items.map((item,i)=><span key={i}><span>{item.label}</span><strong>{formatUsd(item.amount)}</strong></span>)}</div>}{evidence.sources.length>0&&<nav aria-label="Evidence sources">{evidence.sources.map((url,i)=><a href={url} key={url} target="_blank" rel="noreferrer">{url.includes('discord.com/')?'Discord source':'Source'} {i+1} ↗</a>)}</nav>}<details className="finance-source-note"><summary>{label}</summary><div>{evidence.paragraphs.map((p,i)=><p key={i}>{p}</p>)}</div></details></div>;
}

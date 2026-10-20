import {isReleasedProject} from "@/lib/ops/project-status";
import Link from "next/link";
import type { ReactNode } from "react";
import { GameProjectStatusPill } from "./ProjectPill";
import { StudioBadge } from "./StudioBadge";
import { formatUsd } from "@/lib/format-money";
import { formatAdminDate } from "@/lib/format-admin";
import { cents } from "@/lib/budget/money";
export type GameProjectCardData = {
  id: string;
  name: string;
  status: string;
  createdAt: Date | string;
  studioSlug: string;
  studioName: string;
  isOverhead?: boolean;
  isAdvertising?: boolean;
  originalDeadline?: string | null;
  actualReleaseDate?: string | null;
  targetDeadline: string | null;
  projectLead: string | null;
  projectBudgetAmount: string | null;
  livePaidUsd: number;
  liveOpenObligationsUsd: number;
  livePlannedUsd: number;
  adPaidUsd?: number;
  adApprovedUsd?: number;
  adPlannedUsd?: number;
  adUntrackedUsd?: number;
  adReportedUsd?: number;
  adRecordedNativeUsd?: number;
  archivedAt: Date | string | null;
};
export function GameProjectCard({project:p,archiveAction,canEditSettings=true}:{project:GameProjectCardData;onArchive?:()=>void;archiveAction?:ReactNode;canEditSettings?:boolean}){
 const budget=p.isOverhead||p.projectBudgetAmount===null?null:Number(p.projectBudgetAmount),planned=(p.livePlannedUsd??0)+(p.adPlannedUsd??0),paid=p.livePaidUsd+(p.adPaidUsd??0),owed=(cents(p.liveOpenObligationsUsd)-cents(p.livePlannedUsd??0)+cents(p.adApprovedUsd??0))/100,used=(cents(paid)+cents(owed)+cents(planned))/100,remaining=budget===null?null:(cents(budget)-cents(used))/100,href='/admin/projects/'+p.id;
 return <article className="hq-record hq-game-card" data-lifecycle={p.archivedAt?'cancelled':p.status.toLowerCase()} data-condition={remaining!==null&&remaining<0?'over':'normal'}><div className="flex flex-wrap items-center justify-between gap-5"><div className="min-w-0 flex-1"><div className="mb-3 flex gap-2 flex-wrap"><StudioBadge slug={p.studioSlug} name={p.studioName}/><GameProjectStatusPill status={p.status}/>{p.archivedAt&&<span className="hq-chip">Archived · costs retained</span>}</div><Link href={href} className="text-xl font-bold text-white hover:text-emerald-200 break-words">{p.name}</Link>{p.targetDeadline&&!isReleasedProject(p.status)&&<p className="mt-2 text-xs text-zinc-400">📅 {formatAdminDate(p.targetDeadline)}</p>}</div><dl className="hq-game-finances"><div><dt>{p.isOverhead?'Paid':'Used / budget'}</dt><dd className="hq-budget-pair">{formatUsd(p.isOverhead?paid:used)}{!p.isOverhead&&<small> / {budget===null?'Not set':formatUsd(budget)}</small>}</dd></div>{!p.isOverhead&&<div><dt>Ads reported</dt><dd className="text-rose-300" title="Reported delivery, funding may be unknown; report-only costs do not reduce the allocation.">{p.adReportedUsd==null?'—':formatUsd(p.adReportedUsd)}</dd></div>}<div><dt>Still owed</dt><dd>{formatUsd(owed)}</dd></div>{!p.isOverhead&&<div><dt>{remaining!==null&&remaining<0?'Over budget':'Left'}</dt><dd className="hq-game-left">{remaining===null?'Not set':formatUsd(Math.abs(remaining))}</dd></div>}</dl></div>
 <details className="mt-5"><summary className="text-xs text-zinc-400">Costs & actions ⌄</summary><div className="mt-4"><dl className="grid grid-cols-2 sm:grid-cols-4 gap-5 text-sm">{[['Allocation (incl. tracked ads)',budget===null?'Not set':formatUsd(budget)],['Game work paid',formatUsd(p.livePaidUsd)],['Ad cost',formatUsd(p.adPaidUsd??0)],['Untracked ad cost',formatUsd(p.adUntrackedUsd??0)],['Planned',formatUsd(planned)]].map(([label,value])=><div key={label}><dt className="text-xs text-zinc-400">{label}</dt><dd className="mt-2 font-bold">{value}</dd></div>)}</dl><details className="mt-4 text-xs text-zinc-400"><summary>Dates & calculation</summary><p className="mt-3">Original: {p.originalDeadline?formatAdminDate(p.originalDeadline):'Not recorded'} · Released: {p.actualReleaseDate?formatAdminDate(p.actualReleaseDate):'Not recorded'} · {p.projectLead||'Lead unassigned'}</p><p className="mt-2">Used includes paid, approved and planned costs, with tracked ads. Untracked ad cost is report-only with unknown funding. Allocation left is not bank cash.</p></details><nav><Link href={href+'?tab=commitments'}>Review costs ↗</Link><Link href={href+'?tab=payments'}>Payments ↗</Link>{p.isOverhead?<Link href={p.isAdvertising?'/admin/advertising':'/admin/overhead'}>{p.isAdvertising?'Advertising ledger':'Overhead & next bills'} ↗</Link>:canEditSettings&&<Link href={href+'?tab=settings'}>Edit budget ↗</Link>}{archiveAction}</nav></div></details></article>;
}

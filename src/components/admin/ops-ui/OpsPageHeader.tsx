import type {ReactNode} from 'react';
import {FinanceTruboo} from '../FinanceTruboo';
export function OpsPageHeader({title,subtitle,helpTitle,helpBody,actions}:{emoji?:string;title:string;subtitle?:string;helpTitle?:string;helpBody?:string;actions?:ReactNode}){
 return <header className="hq-page-header"><div><h1>{title}</h1>{(subtitle||helpBody)&&<details className="hq-page-help"><summary>About this page ⓘ</summary><div>{subtitle&&<p>{subtitle}</p>}{helpBody&&<p><strong>{helpTitle}</strong>{' · '}{helpBody}</p>}</div></details>}</div><div className="hq-page-mascot"><FinanceTruboo/></div>{actions&&<div className="hq-header-actions">{actions}</div>}</header>;
}

"use client";
import {useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import Link from "next/link";
import {FinanceIcon} from "./FinanceIcon";
import "./admin-workspace.css";
import "./finance-whole-budget.css";

/** Shared visual shell; authentication and permissions stay in the admin layout. */
export function AdminShellFrame({children,navigation,account,banner}: {
  children:ReactNode; navigation:ReactNode; account:ReactNode; banner?:ReactNode;
}) {
  const pathname=usePathname(),[menuOpen,setMenuOpen]=useState(false),[motionPaused,setMotionPaused]=useState(false);
  const overview=pathname==="/admin"||pathname==="/dev/finance";
  return <div className={`finance-shell${overview?"":" finance-workspace"}`} data-section={pathname.split("/")[2]??"overview"} data-motion={motionPaused?"paused":"playing"}><a className="finance-skip" href="#finance-main">Skip to content</a><aside className="finance-sidebar"><div className="finance-brand-row"><Link className="finance-brand" href="/admin"><svg width="43" height="52" viewBox="0 0 44 54" aria-hidden="true"><path fill="currentColor" d="M22 0 8 17h7L4 31h9L1 44h17v10h8V44h17L31 31h9L29 17h7Z"/></svg><span><strong>Forestly</strong><small>Studio HQ</small></span></Link><button className="finance-icon-button finance-menu-button" type="button" aria-label={menuOpen?"Close navigation":"Open navigation"} aria-expanded={menuOpen} aria-controls="finance-navigation" onClick={()=>setMenuOpen(value=>!value)}><FinanceIcon name={menuOpen?"close":"menu"}/></button></div><div id="finance-navigation" className={`finance-navigation${menuOpen?" is-open":""}`} onClick={event=>{if((event.target as HTMLElement).closest("a"))setMenuOpen(false);}}><nav aria-label="Main navigation">{navigation}</nav><div className="finance-sidebar-bottom"><button type="button" className="finance-motion-toggle" aria-pressed={motionPaused} onClick={()=>setMotionPaused(value=>!value)}><FinanceIcon name={motionPaused?"play":"pause"}/>{motionPaused?"Play animation":"Pause animation"}</button><Link href="/admin/settings" className="finance-settings-link"><FinanceIcon name="settings"/>Settings</Link>{account}</div></div></aside><main id="finance-main" className="finance-main" tabIndex={-1}>{banner}{overview?children:<div className="hq-workspace">{children}</div>}</main></div>;
}

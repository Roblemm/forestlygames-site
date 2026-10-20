"use client";
import {useState,type ReactNode} from "react";
import {usePathname} from "next/navigation";
import Link from "next/link";
import {FinanceIcon} from "./FinanceIcon";
import { APP_EYEBROW, APP_SUBTITLE, APP_TITLE } from "@/lib/ops/ui-copy";

/** Shared visual shell; authentication and permissions stay in the admin layout. */
export function AdminShellFrame({children,navigation,account,banner}: {
  children:ReactNode; navigation:ReactNode; account:ReactNode; banner?:ReactNode;
}) {
  const pathname=usePathname(),[menuOpen,setMenuOpen]=useState(false),[motionPaused,setMotionPaused]=useState(false);
  if(pathname==="/admin"||pathname==="/dev/finance")return <div className="finance-shell" data-motion={motionPaused?"paused":"playing"}><a className="finance-skip" href="#finance-main">Skip to overview</a><aside className="finance-sidebar"><div className="finance-brand-row"><Link className="finance-brand" href="/admin"><svg width="43" height="52" viewBox="0 0 44 54" aria-hidden="true"><path fill="currentColor" d="M22 0 8 17h7L4 31h9L1 44h17v10h8V44h17L31 31h9L29 17h7Z"/></svg><span><strong>Forestly</strong><small>Studio HQ</small></span></Link><button className="finance-icon-button finance-menu-button" type="button" aria-label={menuOpen?"Close navigation":"Open navigation"} aria-expanded={menuOpen} aria-controls="finance-navigation" onClick={()=>setMenuOpen(value=>!value)}><FinanceIcon name={menuOpen?"close":"menu"}/></button></div><div id="finance-navigation" className={`finance-navigation${menuOpen?" is-open":""}`} onClick={event=>{if((event.target as HTMLElement).closest("a"))setMenuOpen(false);}}><nav aria-label="Main navigation">{navigation}</nav><div className="finance-sidebar-bottom"><button type="button" className="finance-motion-toggle" aria-pressed={motionPaused} onClick={()=>setMotionPaused(value=>!value)}><FinanceIcon name={motionPaused?"play":"pause"}/>{motionPaused?"Play animation":"Pause animation"}</button><Link href="/admin/settings" className="finance-settings-link"><FinanceIcon name="settings"/>Settings</Link>{account}</div></div></aside><main id="finance-main" className="finance-main" tabIndex={-1}>{banner}{children}</main></div>;
  return (
    <>
      <div className="relative min-h-screen overflow-x-hidden">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_top,rgba(68,211,152,0.16),transparent_28%),radial-gradient(circle_at_85%_15%,rgba(125,211,252,0.12),transparent_22%),linear-gradient(180deg,#070b0c_0%,#091114_45%,#07090d_100%)]" />
        <div className="pointer-events-none fixed inset-x-0 top-0 h-40 bg-[linear-gradient(180deg,rgba(255,255,255,0.04),transparent)]" />
        <div className="relative flex min-h-screen w-full flex-col gap-4 px-3 py-3 sm:flex-row sm:px-4 sm:py-4">
          <aside className="z-20 flex w-full shrink-0 self-start sm:sticky sm:top-4 flex-col rounded-[28px] border border-white/10 bg-zinc-950/78 px-4 py-4 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-xl sm:min-h-[calc(100vh-2rem)] sm:w-[248px] sm:px-4 sm:py-5">
            <div className="mb-5 sm:mb-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.32em] text-emerald-300/90">
                {APP_EYEBROW}
              </p>
              <h1 className="mt-2 font-[family-name:var(--font-heading)] text-[1.6rem] font-semibold tracking-tight text-white">
                {APP_TITLE}
              </h1>
              <p className="mt-2 text-sm text-zinc-400">{APP_SUBTITLE}</p>
            </div>
            <nav className="flex flex-wrap gap-1.5 sm:flex-col sm:flex-nowrap sm:overflow-visible">
              {navigation}
            </nav>
            <div className="mt-5 sm:mt-auto sm:pt-5">
              {account}
            </div>
          </aside>
          <main className="min-w-0 flex-1 rounded-[32px] border border-white/8 bg-zinc-950/42 px-4 py-5 shadow-[0_24px_80px_rgba(0,0,0,0.18)] backdrop-blur-md sm:px-8 sm:py-8">
            {banner}
            {children}
          </main>
        </div>
      </div>
    </>
  );
}

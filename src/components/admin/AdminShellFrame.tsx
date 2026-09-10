import type { ReactNode } from "react";
import { APP_EYEBROW, APP_SUBTITLE, APP_TITLE } from "@/lib/ops/ui-copy";

/** Shared visual shell; authentication and permissions stay in the admin layout. */
export function AdminShellFrame({children,navigation,account,banner}: {
  children:ReactNode; navigation:ReactNode; account:ReactNode; banner?:ReactNode;
}) {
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

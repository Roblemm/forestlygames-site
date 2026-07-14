import type { ReactNode } from "react";

import { stopViewAsAction } from "@/app/admin/actions/permissions";
import { AdminNavLink } from "@/components/admin/AdminNavLink";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import {
  APP_DESCRIPTION,
  APP_EYEBROW,
  APP_STATUS_BADGE,
  APP_SUBTITLE,
  APP_TITLE,
  NAV_ITEMS,
} from "@/lib/ops/ui-copy";

export default function AdminShellLayout({ children }: { children: ReactNode }) {
  const contextPromise = requireAdminPermissionContext();

  return (
    <>
      <div className="relative min-h-screen overflow-x-hidden">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_top,rgba(68,211,152,0.16),transparent_28%),radial-gradient(circle_at_85%_15%,rgba(125,211,252,0.12),transparent_22%),linear-gradient(180deg,#070b0c_0%,#091114_45%,#07090d_100%)]" />
        <div className="pointer-events-none fixed inset-x-0 top-0 h-40 bg-[linear-gradient(180deg,rgba(255,255,255,0.04),transparent)]" />
        <div className="relative mx-auto flex min-h-screen w-full max-w-[1440px] flex-col gap-4 px-3 py-3 sm:flex-row sm:px-4 sm:py-4">
          <aside className="sticky top-0 z-20 flex shrink-0 flex-col rounded-[28px] border border-white/10 bg-zinc-950/78 px-4 py-4 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-xl sm:min-h-[calc(100vh-2rem)] sm:w-[292px] sm:px-5 sm:py-6">
            <div className="mb-6 rounded-[24px] border border-white/8 bg-white/[0.03] p-4 sm:mb-8">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.32em] text-emerald-300/90">
                  {APP_EYEBROW}
                </p>
                <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-emerald-100/90">
                  {APP_STATUS_BADGE}
                </span>
              </div>
              <h1 className="mt-3 font-[family-name:var(--font-heading)] text-[1.65rem] font-semibold tracking-tight text-white">
                {APP_TITLE}
              </h1>
              <p className="mt-2 text-sm leading-6 text-zinc-300">{APP_SUBTITLE}</p>
              <p className="mt-3 text-xs leading-5 text-zinc-500">{APP_DESCRIPTION}</p>
            </div>
            <nav className="flex flex-wrap gap-2 sm:flex-col sm:flex-nowrap sm:overflow-visible">
              <NavItems contextPromise={contextPromise} />
            </nav>
            <div className="mt-6 rounded-[22px] border border-white/8 bg-white/[0.03] p-3 sm:mt-auto sm:pt-4">
              <SignOutButton />
            </div>
          </aside>
          <main className="min-w-0 flex-1 rounded-[32px] border border-white/8 bg-zinc-950/42 px-4 py-5 shadow-[0_24px_80px_rgba(0,0,0,0.18)] backdrop-blur-md sm:px-8 sm:py-8">
            <ImpersonationBanner contextPromise={contextPromise} />
            {children}
          </main>
        </div>
      </div>
    </>
  );
}

async function NavItems({
  contextPromise,
}: {
  contextPromise: ReturnType<typeof requireAdminPermissionContext>;
}) {
  const context = await contextPromise;
  const navItems =
    context.accessibleProjectIds == null
      ? NAV_ITEMS
      : NAV_ITEMS.filter((item) => item.href === "/admin/projects");
  const items = canAccessOwnerArea(context)
    ? [...navItems, { href: "/admin/permissions", label: "Permissions", emoji: "Access" }]
    : navItems;

  return items.map((item) => (
    <AdminNavLink key={item.href} href={item.href} emoji={item.emoji}>
      {item.label}
    </AdminNavLink>
  ));
}

async function ImpersonationBanner({
  contextPromise,
}: {
  contextPromise: ReturnType<typeof requireAdminPermissionContext>;
}) {
  const context = await contextPromise;
  if (!context.isImpersonating) return null;

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-amber-400/25 bg-amber-950/25 px-4 py-3.5 text-sm text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <p>
        Viewing this workspace as <span className="font-semibold">{context.displayName}</span>.
      </p>
      <form action={stopViewAsAction}>
        <button className="rounded-full border border-amber-400/40 bg-amber-950/50 px-3 py-1.5 text-sm font-medium text-amber-100 transition hover:bg-amber-900/45">
          Return to my view
        </button>
      </form>
    </div>
  );
}

import type { ReactNode } from "react";

import { stopViewAsAction } from "@/app/admin/actions/permissions";
import { AdminNavLink } from "@/components/admin/AdminNavLink";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { APP_SUBTITLE, NAV_ITEMS } from "@/lib/ops/ui-copy";

export default function AdminShellLayout({ children }: { children: ReactNode }) {
  const contextPromise = requireAdminPermissionContext();

  return (
    <>
      <div className="relative min-h-screen overflow-x-hidden">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_120%_70%_at_50%_-30%,rgba(52,211,153,0.14),transparent_50%),radial-gradient(ellipse_60%_40%_at_100%_0%,rgba(99,102,241,0.08),transparent)]" />
        <div className="relative mx-auto flex min-h-screen w-full max-w-[1360px] flex-col sm:flex-row">
          <aside className="sticky top-0 z-20 flex shrink-0 flex-col border-b border-white/[0.06] bg-zinc-950/90 px-4 py-4 backdrop-blur-md sm:w-56 sm:border-b-0 sm:border-r sm:px-3 sm:py-8">
            <div className="mb-6 sm:mb-10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-emerald-400/90">ForestlyGames</p>
              <h1 className="mt-1 font-[family-name:var(--font-heading)] text-xl font-semibold tracking-tight text-white">
                ForestlyGames Ops
              </h1>
              <p className="mt-0.5 text-[11px] text-zinc-500">{APP_SUBTITLE}</p>
            </div>
            <nav className="flex flex-wrap gap-1 sm:flex-col sm:flex-nowrap sm:overflow-visible">
              <NavItems contextPromise={contextPromise} />
            </nav>
            <div className="mt-6 sm:mt-auto sm:pt-8">
              <SignOutButton />
            </div>
          </aside>
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-10">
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
    ? [...navItems, { href: "/admin/permissions", label: "Permissions", emoji: "🔐" }]
    : navItems;

  return items.map((l) => (
    <AdminNavLink key={l.href} href={l.href} emoji={l.emoji}>
      {l.label}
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
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-950/30 px-4 py-3 text-sm text-amber-100">
      <p>
        Viewing the dashboard as <span className="font-semibold">{context.displayName}</span>.
      </p>
      <form action={stopViewAsAction}>
        <button className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-1.5 text-sm font-medium text-amber-100 hover:bg-amber-900/45">
          Exit view
        </button>
      </form>
    </div>
  );
}

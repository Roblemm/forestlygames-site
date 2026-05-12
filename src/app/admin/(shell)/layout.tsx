import type { ReactNode } from "react";

import { AdminNavLink } from "@/components/admin/AdminNavLink";
import { SignOutButton } from "@/components/admin/SignOutButton";

const links = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/projects", label: "Projects" },
  { href: "/admin/commitments", label: "Commitments" },
  { href: "/admin/payments", label: "Payments" },
] as const;

export default function AdminShellLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="relative min-h-screen overflow-x-hidden">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_120%_70%_at_50%_-30%,rgba(52,211,153,0.14),transparent_50%),radial-gradient(ellipse_60%_40%_at_100%_0%,rgba(99,102,241,0.08),transparent)]" />
        <div className="relative mx-auto flex min-h-screen w-full max-w-[1360px] flex-col sm:flex-row">
          <aside className="sticky top-0 z-20 flex shrink-0 flex-col border-b border-white/[0.06] bg-zinc-950/90 px-4 py-4 backdrop-blur-md sm:w-56 sm:border-b-0 sm:border-r sm:px-3 sm:py-8">
            <div className="mb-6 sm:mb-10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-emerald-400/90">ForestlyGames</p>
              <h1 className="mt-1 font-[family-name:var(--font-heading)] text-xl font-semibold tracking-tight text-white">
                Budget
              </h1>
              <p className="mt-0.5 text-[11px] text-zinc-500">Operations console</p>
            </div>
            <nav className="flex flex-wrap gap-1 sm:flex-col sm:flex-nowrap sm:overflow-visible">
              {links.map((l) => (
                <AdminNavLink key={l.href} href={l.href}>
                  {l.label}
                </AdminNavLink>
              ))}
            </nav>
            <div className="mt-6 sm:mt-auto sm:pt-8">
              <SignOutButton />
            </div>
          </aside>
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-10">{children}</main>
        </div>
      </div>
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function AdminNavLink({
  href,
  children,
  emoji,
}: {
  href: string;
  children: ReactNode;
  emoji?: string;
}) {
  const pathname = usePathname();
  const active =
    href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      className={`group flex items-center justify-between gap-3 rounded-[18px] border px-3.5 py-3 text-sm transition ${
        active
          ? "border-emerald-400/25 bg-emerald-400/12 text-emerald-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          : "border-white/5 bg-white/[0.02] text-zinc-300 hover:border-white/10 hover:bg-white/[0.05] hover:text-white"
      }`}
    >
      <span className="min-w-0 truncate font-medium">{children}</span>
      {emoji ? (
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] ${
            active
              ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-100"
              : "border-white/10 bg-white/[0.03] text-zinc-500 group-hover:text-zinc-300"
          }`}
        >
          {emoji}
        </span>
      ) : null}
    </Link>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function AdminNavLink({
  href,
  children,
  emoji,
  activeOverride,
}: {
  href: string;
  children: ReactNode;
  emoji?: string;
  activeOverride?: boolean;
}) {
  const pathname = usePathname();
  const active = activeOverride ?? (href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <Link
      href={href}
      className={`group flex items-center gap-3 rounded-[16px] border px-3 py-2.5 text-sm transition ${
        active
          ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-50"
          : "border-transparent bg-transparent text-zinc-300 hover:border-white/8 hover:bg-white/[0.04] hover:text-white"
      }`}
    >
      {emoji ? (
        <span className={`shrink-0 text-base ${active ? "opacity-100" : "opacity-80 group-hover:opacity-100"}`}>
          {emoji}
        </span>
      ) : null}
      <span className="min-w-0 truncate font-medium">{children}</span>
    </Link>
  );
}

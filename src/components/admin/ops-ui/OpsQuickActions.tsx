import Link from "next/link";
import type { ReactNode } from "react";

export type QuickAction = {
  label: string;
  href?: string;
  onClick?: () => void;
  primary?: boolean;
};

export function OpsQuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <div className="rounded-[24px] border border-white/8 bg-white/[0.03] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.24em] text-zinc-500">Quick actions</p>
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => {
          const cls = action.primary
            ? "rounded-full border border-emerald-300/25 bg-emerald-400/12 px-4 py-2 text-sm font-medium text-emerald-50 transition hover:bg-emerald-400/18"
            : "rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.06]";
          if (action.href) {
            return (
              <Link key={action.label} href={action.href} className={cls}>
                {action.label}
              </Link>
            );
          }
          return (
            <button key={action.label} type="button" onClick={action.onClick} className={cls}>
              {action.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function OpsQuickActionsBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

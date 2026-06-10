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
    <div className="flex flex-wrap gap-2">
      {actions.map((action) => {
        const cls = action.primary
          ? "rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-500"
          : "rounded-lg border border-zinc-700 bg-zinc-900/80 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800";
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
  );
}

export function OpsQuickActionsBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

import type { ReactNode } from "react";

import { AdminHelpModal } from "@/components/admin/AdminHelpModal";

type OpsPageHeaderProps = {
  emoji?: string;
  title: string;
  subtitle?: string;
  helpTitle?: string;
  helpBody?: string;
  actions?: ReactNode;
};

export function OpsPageHeader({ emoji, title, subtitle, helpTitle, helpBody, actions }: OpsPageHeaderProps) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4 rounded-[28px] border border-white/8 bg-white/[0.03] px-5 py-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:px-6">
      <div className="min-w-0">
        {emoji ? (
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-emerald-300/80">{emoji}</p>
        ) : null}
        <h1 className="mt-2 font-[family-name:var(--font-heading)] text-2xl font-semibold tracking-tight text-white sm:text-[2rem]">
          {title}
        </h1>
        {subtitle ? <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-400">{subtitle}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        {helpTitle && helpBody ? <AdminHelpModal title={helpTitle} body={helpBody} /> : null}
      </div>
    </div>
  );
}

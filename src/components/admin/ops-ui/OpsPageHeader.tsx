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
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-white">
          {emoji ? <span className="mr-2">{emoji}</span> : null}
          {title}
        </h1>
        {subtitle ? <p className="mt-1 text-sm text-zinc-500">{subtitle}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        {helpTitle && helpBody ? <AdminHelpModal title={helpTitle} body={helpBody} /> : null}
      </div>
    </div>
  );
}

import { robuxToUsdRate } from "@/lib/budget/currency";
import Link from "next/link";
import { redirect } from "next/navigation";

import { CommitmentsPanel } from "@/components/admin/LazyAdminPanels";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { getCachedCommitmentsAdminList } from "@/lib/admin/cached/commitments";
import {
  getCachedBudgetSettingsMap,
  getCachedLedgerAccounts,
  getCachedProjectsForFilter,
} from "@/lib/admin/cached/reference";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { HELP, PAGE_TITLES } from "@/lib/ops/ui-copy";

export const dynamic = "force-dynamic";

export const metadata = { title: "Commitments" };

type PageProps = { searchParams?: Promise<{ project?: string; edit?: string; pay?:string }> };

export default async function AdminCommitmentsPage({ searchParams }: PageProps) {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) {
    redirect("/admin/projects");
  }

  const sp = (await searchParams) ?? {};
  const projectFilter = sp.project?.trim() || null;
  const [rows, settings, projectOptions, ledgerAccounts] = await Promise.all([
    getCachedCommitmentsAdminList(projectFilter),
    getCachedBudgetSettingsMap(),
    getCachedProjectsForFilter(),
    getCachedLedgerAccounts(),
  ]);
  const robuxToUsd = robuxToUsdRate(settings["robux_to_usd"]);
  const accountNames = ledgerAccounts.map((a) => a.accountName);

  return (
    <div className="space-y-6">
      <OpsPageHeader
        emoji={PAGE_TITLES.moneyOwed.emoji}
        title={PAGE_TITLES.moneyOwed.title}
        subtitle="Review upcoming commitments, open roles, and budget lines in one place."
        helpTitle={PAGE_TITLES.moneyOwed.title}
        helpBody={HELP.moneyOwed}
      />
      <form
        method="get"
        action="/admin/commitments"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-zinc-800 bg-zinc-950/40 px-4 py-3"
      >
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          <span>Game filter</span>
          <select
            name="project"
            defaultValue={projectFilter ?? ""}
            className="min-w-[12rem] rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-zinc-100"
          >
            <option value="">All games</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded bg-zinc-700 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-600"
        >
          Apply
        </button>
        {projectFilter ? (
          <Link href="/admin/commitments" className="text-sm text-emerald-400 hover:text-emerald-300">
            Clear filter
          </Link>
        ) : null}
      </form>

      <CommitmentsPanel key={sp.pay??sp.edit??"list"} initialEditId={sp.edit} initialPayId={sp.pay} rows={rows} projectOptions={projectOptions} robuxToUsd={robuxToUsd} accountNames={accountNames} />
    </div>
  );
}

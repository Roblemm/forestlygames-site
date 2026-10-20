import { redirect } from "next/navigation";

import { createFundingSourceAction, updateCoffeePaidSourceAction } from "@/app/admin/actions/settings";
import { GmgFundingPanel } from "@/components/admin/GmgFundingPanel";
import { getGmgFunding } from "@/lib/budget/funding";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { OpsShowDetails } from "@/components/admin/ops-ui/OpsShowDetails";
import { getCachedGmgKpis } from "@/lib/admin/cached/overview";
import { getCachedFundingSources, getCachedLedgerAccounts } from "@/lib/admin/cached/reference";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY } from "@/lib/budget/coffee-gmg-fund";
import { formatUsd } from "@/lib/format-money";
import { gmgBudgetTitle, HELP, PAGE_TITLES } from "@/lib/ops/ui-copy";

export const metadata = {
  title: "Settings",
};

export default async function AdminSettingsPage() {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) {
    redirect("/admin/projects");
  }

  const [gmg, fundingSources, ledgerAccounts, funding] = await Promise.all([
    getCachedGmgKpis(),
    getCachedFundingSources(),
    getCachedLedgerAccounts(),
    getGmgFunding(),
  ]);

  const coffeePaidSource = gmg?.coffeePaidSourceAccount ?? "";
  const accountOptions = ledgerAccounts.map((a) => a.accountName);

  return (
    <div className="space-y-10 pb-16">
      <OpsPageHeader
        emoji={PAGE_TITLES.settings.emoji}
        title={PAGE_TITLES.settings.title}
        subtitle="Studio budgets and funding pools"
        helpTitle={PAGE_TITLES.settings.title}
        helpBody={HELP.settings}
      />

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-semibold text-white">PartnerStudio studio budget</h2>
        <p className="mt-1 text-sm text-zinc-400">Received funding sets the studio budget. Coffee’s unpaid promise stays separate.</p>
        {gmg ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-sm text-zinc-400">
              {funding.fundingReceivedTotal === null ? "Historical limit" : "Funded budget"}: <span className="font-medium tabular-nums text-zinc-200">{formatUsd(gmg.cap)}</span>
            </p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-zinc-500">PartnerStudio studio not configured.</p>
        )}
        <div className="mt-5"><GmgFundingPanel funding={funding}/></div>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-semibold text-white">Coffee payouts account</h2>
        <p className="mt-1 text-sm text-zinc-500">Which account name counts as Coffee paid on the PartnerStudio budget board.</p>
        <form action={updateCoffeePaidSourceAction} className="mt-4 flex max-w-xl flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-zinc-400">
            Account name
            <input
              name="accountName"
              list="ledger-account-names"
              defaultValue={coffeePaidSource}
              placeholder="Coffee's PartnerStudio Fund"
              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100"
            />
            <datalist id="ledger-account-names">
              {accountOptions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <button type="submit" className="rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500">
            Save
          </button>
        </form>
        <OpsShowDetails summary="Show technical details" className="mt-4">
          <p className="text-xs text-zinc-500">
            Matches <code className="text-zinc-400">payments.method</code> exactly. Setting key:{" "}
            <code className="text-zinc-400">{PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY}</code>.
            {gmg ? ` Current cap: ${gmgBudgetTitle(formatUsd(gmg.cap))}.` : null}
          </p>
        </OpsShowDetails>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-semibold text-white">Funding sources</h2>
        <p className="mt-1 text-sm text-zinc-500">Pools attributed on projects (e.g. Maple Demo Fund, internal).</p>
        {fundingSources.length > 0 ? (
          <ul className="mt-4 space-y-2 text-sm text-zinc-300">
            {fundingSources.map((f) => (
              <li key={f.id} className="rounded-lg border border-zinc-800 bg-zinc-950/50 px-3 py-2">
                <span className="font-medium text-white">{f.name}</span>
                {f.notes?.trim() ? <span className="mt-1 block text-xs text-zinc-500">{f.notes}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-zinc-500">No funding sources yet.</p>
        )}
        <form action={createFundingSourceAction} className="mt-4 grid max-w-xl gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
            New funding source
            <input required name="name" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
            Notes (optional)
            <input name="notes" className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-100" />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className="rounded border border-zinc-600 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-800">
              Add funding source
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

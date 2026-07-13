import { redirect } from "next/navigation";

import { ColumnHint } from "@/components/admin/ColumnHint";
import { OpsPageHeader } from "@/components/admin/ops-ui/OpsPageHeader";
import { getCachedLedgerAccounts, getCachedResourceLines } from "@/lib/admin/cached/reference";
import { canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { toNumber } from "@/lib/budget/numbers";
import { formatRobux, formatUsd } from "@/lib/format-money";
import { HELP, PAGE_TITLES } from "@/lib/ops/ui-copy";

export const metadata = {
  title: "Funds",
};

export default async function AdminResourcesPage() {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) {
    redirect("/admin/projects");
  }

  const [resourceLines, ledgerAccounts] = await Promise.all([getCachedResourceLines(), getCachedLedgerAccounts()]);

  return (
    <div className="space-y-10 pb-16">
      <OpsPageHeader
        emoji={PAGE_TITLES.funds.emoji}
        title={PAGE_TITLES.funds.title}
        helpTitle={PAGE_TITLES.funds.title}
        helpBody={HELP.funds}
      />

      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">Available funds</h2>
        {resourceLines.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">
            No resource lines yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-700/50 bg-zinc-900/30">
            <table className="min-w-[640px] text-left text-sm">
              <thead className="border-b border-zinc-700/50 bg-zinc-900/80 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-3 py-3">
                    <ColumnHint helpKey="resourceOwner">Owner</ColumnHint>
                  </th>
                  <th className="px-3 py-3">
                    <ColumnHint helpKey="resourceType">Type</ColumnHint>
                  </th>
                  <th className="px-3 py-3 text-right">Native</th>
                  <th className="px-3 py-3 text-right">
                    <ColumnHint helpKey="resourceUsd">USD equiv.</ColumnHint>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {resourceLines.map((r) => (
                  <tr key={r.id} className="text-zinc-300">
                    <td className="px-3 py-3">{r.ownerLabel?.trim() || "—"}</td>
                    <td className="px-3 py-3">{r.resourceType}</td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {r.amountNative != null ? formatRobux(toNumber(r.amountNative)) : "—"}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-emerald-200/90">
                      {formatUsd(toNumber(r.usdEquivalent))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">Accounts / funding sources</h2>
        {ledgerAccounts.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">
            No ledger accounts yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-700/50 bg-zinc-900/30">
            <table className="min-w-[720px] text-left text-sm">
              <thead className="border-b border-zinc-700/50 bg-zinc-900/80 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-3 py-3">
                    <ColumnHint helpKey="accountName">Account</ColumnHint>
                  </th>
                  <th className="px-3 py-3">
                    <ColumnHint helpKey="accountType">Type</ColumnHint>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <ColumnHint helpKey="accountBalance">Balance</ColumnHint>
                  </th>
                  <th className="px-3 py-3 text-right">
                    <ColumnHint helpKey="usdEquivalent">USD equiv.</ColumnHint>
                  </th>
                  <th className="px-3 py-3">
                    <ColumnHint helpKey="owner">Owner</ColumnHint>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {ledgerAccounts.map((a) => (
                  <tr key={a.id} className="text-zinc-300">
                    <td className="px-3 py-3 font-medium text-white">{a.accountName}</td>
                    <td className="px-3 py-3">{a.accountType}</td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      {a.balanceNative != null
                        ? a.accountType.toLowerCase().includes("robux")
                          ? formatRobux(toNumber(a.balanceNative))
                          : formatUsd(toNumber(a.balanceNative))
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-emerald-200/90">
                      {formatUsd(toNumber(a.usdEquivalent))}
                    </td>
                    <td className="px-3 py-3">{a.ownerLabel?.trim() || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

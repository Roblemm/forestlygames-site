import Link from "next/link";

import { AdminHelpModal } from "@/components/admin/AdminHelpModal";
import { CommitmentsPanel } from "@/components/admin/CommitmentsPanel";
import { getBudgetSettingsMap, getCommitmentsAdminList, getLedgerAccounts, getProjectsForFilter } from "@/lib/budget/queries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Commitments" };

const COMMITMENTS_HELP =
  "Read-only grid: click Edit (Pay… when APPROVED with a balance). Editor: Person + Role stored as one person_label — empty person = open hire (OPEN · role); check Budget line only for a single expense label (e.g. Ads). Amounts are USD equivalent; Robux uses your Settings rate. Pay in the Paid column only for APPROVED lines with a remaining balance. Default order: unpaid first; use “Unpaid first” to reset.";

type PageProps = { searchParams?: Promise<{ project?: string }> };

export default async function AdminCommitmentsPage({ searchParams }: PageProps) {
  const sp = (await searchParams) ?? {};
  const projectFilter = sp.project?.trim() || null;
  const [rows, settings, projectOptions, ledgerAccounts] = await Promise.all([
    getCommitmentsAdminList(projectFilter),
    getBudgetSettingsMap(),
    getProjectsForFilter(),
    getLedgerAccounts(),
  ]);
  const robuxToUsd = Number(settings["robux_to_usd"] ?? "0.0035") || 0.0035;
  const accountNames = ledgerAccounts.map((a) => a.accountName);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">Commitments</h2>
        <AdminHelpModal title="Commitments" body={COMMITMENTS_HELP} />
      </div>
      <form
        method="get"
        action="/admin/commitments"
        className="flex flex-wrap items-end gap-3 rounded-lg border border-zinc-800 bg-zinc-950/40 px-4 py-3"
      >
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          <span>Project filter</span>
          <select
            name="project"
            defaultValue={projectFilter ?? ""}
            className="min-w-[12rem] rounded border border-zinc-700 bg-zinc-900 px-2 py-2 text-sm text-zinc-100"
          >
            <option value="">All projects</option>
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

      <CommitmentsPanel rows={rows} projectOptions={projectOptions} robuxToUsd={robuxToUsd} accountNames={accountNames} />
    </div>
  );
}

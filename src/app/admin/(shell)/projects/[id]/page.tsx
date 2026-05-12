import Link from "next/link";
import { notFound } from "next/navigation";

import { AdminHelpModal } from "@/components/admin/AdminHelpModal";
import { ProjectWorkspace, type WorkspaceCommitmentRow } from "@/components/admin/ProjectWorkspace";
import { getBudgetSettingsMap, getCommitmentsWithPaymentsForProject, getLedgerAccounts, getProjectById } from "@/lib/budget/queries";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  const data = await getProjectById(id);
  return { title: data?.project.name ?? "Project" };
}

const PROJECT_HELP =
  "Person and role are two fields in the form; they combine into one label on the line. Leave person empty for an open role. “Budget line only” is for expenses like ads, not a hire. Pay appears when status is APPROVED and money is still owed. PAID updates automatically when recorded payments cover the full amount.";

export default async function AdminProjectDetailPage({ params }: PageProps) {
  const { id } = await params;
  const data = await getProjectById(id);
  if (!data) notFound();
  const { project, studio } = data;
  const [settings, commitmentRows, accounts] = await Promise.all([
    getBudgetSettingsMap(),
    getCommitmentsWithPaymentsForProject(id),
    getLedgerAccounts(),
  ]);
  const robuxToUsd = Number(settings["robux_to_usd"] ?? "0.0035") || 0.0035;
  const isOverhead = project.isOverhead;

  const workspaceProject = {
    id: project.id,
    name: project.name,
    status: project.status,
    fundingSourceId: project.fundingSourceId,
    projectBudgetAmount: project.projectBudgetAmount,
    studioCapReserve: project.studioCapReserve,
    robuxBudgetAlloc: project.robuxBudgetAlloc,
    usdBudgetSheet: project.usdBudgetSheet,
    budgetsTotalUsdSheet: project.budgetsTotalUsdSheet,
    budgetSourceSheet: project.budgetSourceSheet,
    countsAgainstStudioCap: project.countsAgainstStudioCap,
    budgetRule: project.budgetRule,
  };

  const serializedRows: WorkspaceCommitmentRow[] = commitmentRows.map(({ commitment: c, payments: pays, paid }) => ({
    commitment: {
      id: c.id,
      personLabel: c.personLabel,
      amount: c.amount,
      currency: c.currency,
      dueDate: c.dueDate,
      status: c.status,
      agreementNeedsReview: c.agreementNeedsReview,
    },
    paid,
    payments: pays.map((p) => ({
      id: p.id,
      amount: p.amount,
      paidAtIso: p.paidAt.toISOString(),
      method: p.method,
      reference: p.reference,
      notes: p.notes,
    })),
  }));

  const accountNames = accounts.map((a) => a.accountName);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0">
          <Link href="/admin/projects" className="text-sm text-emerald-400 hover:text-emerald-300">
            ← Projects
          </Link>
        </p>
        <AdminHelpModal title="Project" body={PROJECT_HELP} />
      </div>

      <ProjectWorkspace
        projectId={id}
        studioSlug={studio?.slug ?? ""}
        studioName={studio?.name ?? ""}
        isOverhead={isOverhead}
        robuxToUsd={robuxToUsd}
        accountNames={accountNames}
        project={workspaceProject}
        commitmentRows={serializedRows}
      />
    </div>
  );
}

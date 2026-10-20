import { robuxToUsdRate } from "@/lib/budget/currency";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminHelpModal } from "@/components/admin/AdminHelpModal";
import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";
import { ProjectWorkspace } from "@/components/admin/LazyAdminPanels";
import type { WorkspaceCommitmentRow } from "@/components/admin/ProjectWorkspace";
import { getCachedProjectDetailBundle } from "@/lib/admin/cached/project-detail";
import { getCachedProjectsForFilter } from "@/lib/admin/cached/reference";
import { getCachedStudios } from "@/lib/admin/cached/projects";
import { assertProjectAccess, canAccessOwnerArea, requireAdminPermissionContext } from "@/lib/admin/permissions";
import { parsePaymentStatus } from "@/lib/budget/payment-status";
import { toIsoTimestamp } from "@/lib/format-admin";
import { describeAdminActivityEntry } from "@/lib/ops/activity-display";
import { getAdvertisingGameFinancials, getProjectReportedAdvertisingCosts } from "@/lib/budget/queries/advertising";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  const { projectData } = await getCachedProjectDetailBundle(id);
  return { title: projectData?.project.name ?? "Project" };
}

const PROJECT_HELP =
  "Use tabs to switch between overview, commitments, payments, notes, and settings. Activity on the Notes tab records edits, commitments, and payments automatically.";

async function ProjectDetailContent({ id }: { id: string }) {
  const context = await requireAdminPermissionContext();
  if (!context.accessibleProjectIds?.includes(id) && context.accessibleProjectIds != null) {
    notFound();
  }
  const [{ projectData, commitmentRows, accounts, activity, fundingSources, settings }, projectOptions, studios, reportedAdvertising, advertisingFinancials] =
    await Promise.all([
      getCachedProjectDetailBundle(id),
      getCachedProjectsForFilter(),
      getCachedStudios(),
      getProjectReportedAdvertisingCosts(id),
      getAdvertisingGameFinancials(),
    ]);
  if (!projectData) notFound();
  const { project, studio } = projectData;
  const robuxToUsd = robuxToUsdRate(settings["robux_to_usd"]);

  const fundingSourceName =
    project.fundingSourceId != null
      ? fundingSources.find((f) => f.id === project.fundingSourceId)?.name ?? null
      : null;

  const workspaceProject = {
    id: project.id,
    name: project.name,
    owningStudioId: project.owningStudioId,
    status: project.status,
    fundingSourceId: project.fundingSourceId,
    fundingSourceName,
    projectBudgetAmount: project.projectBudgetAmount,
    studioCapReserve: project.studioCapReserve,
    robuxBudgetAlloc: project.robuxBudgetAlloc,
    usdBudgetSheet: project.usdBudgetSheet,
    budgetsTotalUsdSheet: project.budgetsTotalUsdSheet,
    budgetSourceSheet: project.budgetSourceSheet,
    countsAgainstStudioCap: project.countsAgainstStudioCap,
    budgetRule: project.budgetRule,
    startDate: project.startDate,
    originalDeadline: project.originalDeadline,
    targetDeadline: project.targetDeadline,
    actualReleaseDate: project.actualReleaseDate,
    projectLead: project.projectLead,
    notes: project.notes,
    archivedAt: project.archivedAt ? toIsoTimestamp(project.archivedAt) : null,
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
      isLocked: c.isLocked,
      notes: c.notes,
    },
    paid,
    payments: pays.map((p) => ({
      id: p.id,
      amount: p.amount,
      currency: c.currency,
      paidAtIso: toIsoTimestamp(p.paidAt),
      method: p.method,
      reference: p.reference,
      notes: p.notes,
      status: parsePaymentStatus(p.status),
    })),
  }));

  return (
    <ProjectWorkspace
      projectId={id}
      studioSlug={studio?.slug ?? ""}
      studioName={studio?.name ?? ""}
      isOverhead={project.isOverhead}
      robuxToUsd={robuxToUsd}
      accountNames={accounts.map((a) => a.accountName)}
      project={workspaceProject}
      commitmentRows={serializedRows}
      activity={activity.map((a) => ({
        id: a.id,
        eventType: a.eventType,
        summary: describeAdminActivityEntry({
          eventType: a.eventType,
          summary: a.summary,
          projectName: project.name,
          before: a.before,
          after: a.after,
          metadata: a.metadata,
        }),
        actorLabel: a.actorLabel,
        createdAtIso: toIsoTimestamp(a.createdAt),
      }))}
      fundingSources={fundingSources.map((f) => ({ id: f.id, name: f.name }))}
      projectOptions={projectOptions.map((p) => ({ id: p.id, name: p.name }))}
      studios={studios.map((s) => ({ id: s.id, name: s.name, slug: s.slug }))}
      canManageSettings={context.accessibleProjectIds == null}
      canManageBudgetLocks={canAccessOwnerArea(context)}
      reportedAdvertising={reportedAdvertising}
      canViewAdvertisingLedger={canAccessOwnerArea(context)}
      advertisingFinancials={advertisingFinancials[id]}
    />
  );
}

export default async function AdminProjectDetailPage({ params }: PageProps) {
  const { id } = await params;
  await assertProjectAccess(id);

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
      <Suspense fallback={<AdminSectionSkeleton rows={10} />}>
        <ProjectDetailContent id={id} />
      </Suspense>
    </div>
  );
}

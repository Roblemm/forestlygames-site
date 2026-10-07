import { desc, eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments, projects, studios } from "@/db/schema";

export async function getPaymentsHistory(limit = 400, projectId?: string | null) {
  const db = getDb();
  return db
    .select({
      id: payments.id,
      amount: payments.amount,
      currency: commitments.currency,
      paidAt: payments.paidAt,
      method: payments.method,
      reference: payments.reference,
      notes: payments.notes,
      status: payments.status,
      commitmentId: commitments.id,
      personLabel: commitments.personLabel,
      projectId: projects.id,
      projectName: projects.name,
      studioSlug: studios.slug,
      studioName: studios.name,
    })
    .from(payments)
    .innerJoin(commitments, eq(payments.commitmentId, commitments.id))
    .innerJoin(projects, eq(commitments.projectId, projects.id))
    .innerJoin(studios, eq(projects.owningStudioId, studios.id))
    .where(projectId ? eq(projects.id, projectId) : sql`true`)
    .orderBy(desc(payments.paidAt))
    .limit(limit);
}

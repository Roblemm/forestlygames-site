import { and, asc, eq, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments, projects, studios } from "@/db/schema";
import { toNumber } from "@/lib/budget/numbers";

export async function getProjectById(id: string) {
  const db = getDb();
  const [p] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!p) return null;
  const [s] = await db.select().from(studios).where(eq(studios.id, p.owningStudioId)).limit(1);
  return { project: p, studio: s ?? null };
}

export async function getCommitmentsWithPaymentsForProject(projectId: string) {
  const db = getDb();
  const coms = await db
    .select()
    .from(commitments)
    .where(eq(commitments.projectId, projectId))
    .orderBy(asc(commitments.dueDate), asc(commitments.createdAt));
  if (coms.length === 0) return [];
  const ids = coms.map((c) => c.id);
  const pays = await db
    .select()
    .from(payments)
    .where(and(inArray(payments.commitmentId, ids), eq(payments.status, "Recorded")))
    .orderBy(payments.paidAt);
  const byC = new Map<string, (typeof pays)[number][]>();
  for (const p of pays) {
    const arr = byC.get(p.commitmentId) ?? [];
    arr.push(p);
    byC.set(p.commitmentId, arr);
  }
  return coms.map((c) => {
    const list = byC.get(c.id) ?? [];
    const paid = list.reduce((s, p) => s + toNumber(p.amount), 0);
    return { commitment: c, payments: list, paid };
  });
}

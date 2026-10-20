import { amountToUsdSql } from "./currency-sql";
import { getDb, type Db } from "@/db";
import { sql } from "drizzle-orm";
import { cents, lineBalance } from "./money";

export type FinancialLine = {
  id: string;
  notes?:string|null;
  public_code?:string|null;
  project_id: string;
  project_name: string;
  studio_slug: string;
  is_overhead: boolean;
  counts_against_studio_cap: boolean;
  label: string;
  amount: string;
  status: string;
  due_date: string | null;
  paid: string;
  pending: string;
  currency: string;
  archived: boolean;
};
/** Amount, paid, and pending are USD equivalents; currency identifies the source.
 * One statement gives all projections a consistent ledger snapshot. Archive affects navigation, never financial history. */
export async function getFinancialLines(db: Db = getDb()): Promise<FinancialLine[]> {
  const result = await db
    .execute(sql`SELECT c.id,c.notes,c.public_code,c.project_id,p.name AS project_name,s.slug AS studio_slug,
    p.is_overhead,p.counts_against_studio_cap,c.person_label AS label,
    (${amountToUsdSql(sql`c.amount`, sql`c.currency`)})::text AS amount,c.status,c.due_date::text,
    c.currency,(p.archived_at IS NOT NULL) AS archived,
    (${amountToUsdSql(sql`coalesce(pay.paid,0)`, sql`c.currency`)})::text AS paid,
    (${amountToUsdSql(sql`coalesce(pay.pending,0)`, sql`c.currency`)})::text AS pending
    FROM commitments c JOIN projects p ON p.id=c.project_id JOIN studios s ON s.id=p.owning_studio_id
    LEFT JOIN (SELECT commitment_id,sum(amount) FILTER (WHERE status='Recorded') AS paid,
      sum(amount) FILTER (WHERE status='Pending') AS pending FROM payments GROUP BY commitment_id) pay ON pay.commitment_id=c.id`);
  return result.rows as FinancialLine[];
}
export function summarizeLines(lines: FinancialLine[]) {
  let paid = 0,
    approved = 0,
    planned = 0,
    excess = 0,
    pending = 0;
  for (const line of lines) {
    const balance = lineBalance(line.amount, line.paid, line.status);
    paid += cents(line.paid);
    approved += balance.approved;
    planned += balance.planned;
    excess += balance.excess;
    pending += cents(line.pending);
  }
  return {
    paid: paid / 100,
    approved: approved / 100,
    planned: planned / 100,
    excess: excess / 100,
    pending: pending / 100,
    total: (paid + approved + planned) / 100,
  };
}

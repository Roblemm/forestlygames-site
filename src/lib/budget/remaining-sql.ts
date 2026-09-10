import {sql} from 'drizzle-orm';
import {commitments} from '@/db/schema';
/** Keep the outer table qualified: Drizzle unqualifies columns in single-table selects. */
export const remainingCommitmentSql=sql`greatest(${commitments.amount} - coalesce((SELECT sum(bp.amount) FROM payments bp WHERE bp.commitment_id = "commitments"."id" AND bp.status = 'Recorded'),0),0)`;

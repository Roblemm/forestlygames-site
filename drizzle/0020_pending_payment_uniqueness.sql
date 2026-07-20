-- Pending rows are requests, not ledger entries. Once a commitment is settled or
-- cancelled, any remaining request is stale and must not remain in the queue.
DELETE FROM "payments" AS p
USING "commitments" AS c
WHERE p."commitment_id" = c."id"
  AND p."status" = 'Pending'
  AND c."status" IN ('PAID', 'CANCELLED');
--> statement-breakpoint

-- Older bot interactions could insert the same request more than once. Preserve
-- the latest request for each still-open commitment before enforcing uniqueness.
WITH ranked_pending AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "commitment_id"
      ORDER BY "created_at" DESC, "id" DESC
    ) AS duplicate_rank
  FROM "payments"
  WHERE "status" = 'Pending'
)
DELETE FROM "payments" AS p
USING ranked_pending AS ranked
WHERE p."id" = ranked."id"
  AND ranked.duplicate_rank > 1;
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "payments_one_pending_per_commitment_idx"
  ON "payments" ("commitment_id")
  WHERE "status" = 'Pending';

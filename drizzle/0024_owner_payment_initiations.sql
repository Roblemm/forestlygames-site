ALTER TABLE payment_initiations
  ADD COLUMN IF NOT EXISTS owner_notified_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS owner_completed_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS owner_completed_by_discord_user_id text;

ALTER TABLE payment_initiations
  ADD CONSTRAINT payment_initiations_owner_completed_by_discord_user_id_fk
  FOREIGN KEY (owner_completed_by_discord_user_id) REFERENCES discord_users(id) ON DELETE SET NULL;

-- Preserve completion history from the former Coffee workflow when this migration
-- is applied to an environment that already has completed initiations.
UPDATE payment_initiations
SET owner_completed_at = coffee_paid_at,
    owner_completed_by_discord_user_id = coffee_paid_by_discord_user_id
WHERE owner_completed_at IS NULL AND coffee_paid_at IS NOT NULL;

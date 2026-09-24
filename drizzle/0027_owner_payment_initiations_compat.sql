ALTER TABLE payment_initiations
  ADD COLUMN IF NOT EXISTS owner_notified_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS owner_completed_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS owner_completed_by_discord_user_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'payment_initiations_owner_completed_by_discord_user_id_fk'
  ) THEN
    ALTER TABLE payment_initiations
      ADD CONSTRAINT payment_initiations_owner_completed_by_discord_user_id_fk
      FOREIGN KEY (owner_completed_by_discord_user_id) REFERENCES discord_users(id) ON DELETE SET NULL;
  END IF;
END $$;

UPDATE payment_initiations
SET owner_completed_at = coffee_paid_at,
    owner_completed_by_discord_user_id = coffee_paid_by_discord_user_id
WHERE owner_completed_at IS NULL AND coffee_paid_at IS NOT NULL;

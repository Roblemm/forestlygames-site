ALTER TABLE commitments
ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false;

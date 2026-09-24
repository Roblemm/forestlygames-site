ALTER TABLE agreement_threads
  ADD COLUMN IF NOT EXISTS proposed_currency text NOT NULL DEFAULT 'USD';

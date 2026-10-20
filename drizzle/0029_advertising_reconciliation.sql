-- Attribution and funding evidence only. Existing financial ledgers and caps are unchanged.
CREATE TABLE IF NOT EXISTS advertising_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid NOT NULL UNIQUE REFERENCES studios(id) ON DELETE RESTRICT,
  name text NOT NULL DEFAULT 'Advertising', notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS advertising_game_mappings (
  source_account_id text NOT NULL, universe_id text NOT NULL,
  studio_id uuid REFERENCES studios(id) ON DELETE RESTRICT,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  label text NOT NULL, updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(source_account_id, universe_id),
  CONSTRAINT advertising_mapping_project_studio CHECK(project_id IS NULL OR studio_id IS NOT NULL),
  CONSTRAINT advertising_mapping_universe CHECK(universe_id ~ '^[0-9]+$')
);
CREATE OR REPLACE FUNCTION check_advertising_mapping_studio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects WHERE id=NEW.project_id AND owning_studio_id=NEW.studio_id) THEN
    RAISE EXCEPTION 'Advertising project and studio must match';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advertising_mapping_studio ON advertising_game_mappings;
CREATE TRIGGER advertising_mapping_studio BEFORE INSERT OR UPDATE ON advertising_game_mappings FOR EACH ROW EXECUTE FUNCTION check_advertising_mapping_studio();
CREATE TABLE IF NOT EXISTS reported_ad_spend (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source_account_id text NOT NULL,
  campaign_id text NOT NULL, campaign_name text NOT NULL DEFAULT '', universe_id text NOT NULL,
  report_date date NOT NULL, amount numeric(14,2) NOT NULL CHECK(amount>=0),
  currency text NOT NULL CHECK(currency IN ('USD','Ad Credit')),
  report_view text NOT NULL CHECK(report_view IN ('Default','AllUsers')),
  funding_label text NOT NULL DEFAULT 'Unknown' CHECK(funding_label='Unknown'),
  source_filename text NOT NULL, imported_by text NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  imported_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reported_ad_spend_identity UNIQUE(source_account_id,campaign_id,report_date,currency,report_view),
  CONSTRAINT reported_ad_spend_universe CHECK(universe_id ~ '^[0-9]+$')
);
CREATE INDEX IF NOT EXISTS reported_ad_spend_game_date_idx ON reported_ad_spend(source_account_id,universe_id,report_date);
CREATE TABLE IF NOT EXISTS finance_reconciliation_baselines (
  key text PRIMARY KEY, studio_id uuid NOT NULL REFERENCES studios(id) ON DELETE RESTRICT,
  cutoff_date date NOT NULL, agreed_position text NOT NULL, source_url text,
  source_messages jsonb NOT NULL DEFAULT '[]'::jsonb,
  opening_bank_balance numeric(14,2), notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION preserve_finance_reconciliation_agreement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.key,NEW.studio_id,NEW.cutoff_date,NEW.agreed_position,NEW.source_url,NEW.source_messages,NEW.opening_bank_balance)
 IS DISTINCT FROM ROW(OLD.key,OLD.studio_id,OLD.cutoff_date,OLD.agreed_position,OLD.source_url,OLD.source_messages,OLD.opening_bank_balance) THEN
   RAISE EXCEPTION 'A reconciliation agreement is immutable; add a separately identified baseline';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS finance_reconciliation_agreement_immutable ON finance_reconciliation_baselines;
CREATE TRIGGER finance_reconciliation_agreement_immutable BEFORE UPDATE ON finance_reconciliation_baselines FOR EACH ROW EXECUTE FUNCTION preserve_finance_reconciliation_agreement();
CREATE TABLE IF NOT EXISTS payment_funding_details (
  payment_id uuid PRIMARY KEY REFERENCES payments(id) ON DELETE CASCADE,
  paid_by text NOT NULL CHECK(paid_by IN ('business','coffee','loddy','other','unknown')),
  account_label text, evidence text, notes text, updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',clock_timestamp())
);

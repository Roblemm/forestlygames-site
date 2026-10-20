ALTER TABLE advertising_budgets ADD COLUMN IF NOT EXISTS expense_project_id uuid UNIQUE REFERENCES projects(id) ON DELETE RESTRICT;
CREATE TABLE IF NOT EXISTS advertising_commitment_attributions (
  commitment_id uuid PRIMARY KEY REFERENCES commitments(id) ON DELETE CASCADE,
  game_project_id uuid REFERENCES projects(id) ON DELETE RESTRICT,
  universe_id text CONSTRAINT advertising_attribution_universe CHECK(universe_id IS NULL OR universe_id ~ '^[0-9]+$'),
  source_account_id text, evidence text NOT NULL CONSTRAINT advertising_attribution_evidence CHECK(length(trim(evidence)) > 0),
  created_by text NOT NULL, updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION validate_advertising_expense_project() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.expense_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects p WHERE p.id=NEW.expense_project_id AND p.owning_studio_id=NEW.studio_id AND p.is_overhead AND p.counts_against_studio_cap AND p.project_budget_amount IS NULL) THEN
    RAISE EXCEPTION 'Advertising expense project must be same-studio Overhead, counted against the cap, with no game allocation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advertising_expense_project_check ON advertising_budgets;
CREATE TRIGGER advertising_expense_project_check BEFORE INSERT OR UPDATE ON advertising_budgets FOR EACH ROW EXECUTE FUNCTION validate_advertising_expense_project();
CREATE OR REPLACE FUNCTION validate_advertising_commitment_attribution() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expense_studio uuid;
BEGIN
  SELECT p.owning_studio_id INTO expense_studio FROM commitments c JOIN projects p ON p.id=c.project_id JOIN advertising_budgets b ON b.expense_project_id=p.id WHERE c.id=NEW.commitment_id;
  IF expense_studio IS NULL THEN RAISE EXCEPTION 'Advertising commitment must be in its studio Advertising expense project'; END IF;
  IF NEW.game_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects p WHERE p.id=NEW.game_project_id AND p.owning_studio_id=expense_studio AND NOT p.is_overhead) THEN
    RAISE EXCEPTION 'Advertising game attribution must match the expense studio and identify a game';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advertising_commitment_attribution_check ON advertising_commitment_attributions;
CREATE TRIGGER advertising_commitment_attribution_check BEFORE INSERT OR UPDATE ON advertising_commitment_attributions FOR EACH ROW EXECUTE FUNCTION validate_advertising_commitment_attribution();
CREATE OR REPLACE FUNCTION protect_advertising_commitment_studio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM advertising_commitment_attributions a WHERE a.commitment_id=NEW.id) AND NOT EXISTS(
    SELECT 1 FROM advertising_budgets b JOIN projects p ON p.id=b.expense_project_id
    JOIN advertising_commitment_attributions a ON a.commitment_id=NEW.id
    LEFT JOIN projects game ON game.id=a.game_project_id
    WHERE b.expense_project_id=NEW.project_id AND (a.game_project_id IS NULL OR game.owning_studio_id=p.owning_studio_id)
  ) THEN RAISE EXCEPTION 'Attributed advertising must remain in a matching studio Advertising expense project'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advertising_commitment_studio_check ON commitments;
CREATE TRIGGER advertising_commitment_studio_check BEFORE UPDATE OF project_id ON commitments FOR EACH ROW EXECUTE FUNCTION protect_advertising_commitment_studio();

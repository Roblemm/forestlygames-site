CREATE OR REPLACE FUNCTION protect_advertising_project_boundary() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM advertising_budgets b WHERE b.expense_project_id=NEW.id AND (b.studio_id<>NEW.owning_studio_id OR NOT NEW.is_overhead OR NOT NEW.counts_against_studio_cap OR NEW.project_budget_amount IS NOT NULL)) THEN
    RAISE EXCEPTION 'Advertising expense project must retain its studio, cap accounting and separate allocation';
  END IF;
  IF EXISTS(SELECT 1 FROM advertising_commitment_attributions a JOIN commitments c ON c.id=a.commitment_id JOIN projects expense ON expense.id=c.project_id WHERE a.game_project_id=NEW.id AND (expense.owning_studio_id<>NEW.owning_studio_id OR NEW.is_overhead)) THEN
    RAISE EXCEPTION 'Attributed advertising game must retain its matching studio and game classification';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advertising_project_boundary_check ON projects;
CREATE TRIGGER advertising_project_boundary_check BEFORE UPDATE OF owning_studio_id,is_overhead,counts_against_studio_cap,project_budget_amount ON projects FOR EACH ROW EXECUTE FUNCTION protect_advertising_project_boundary();

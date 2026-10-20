CREATE TABLE IF NOT EXISTS overhead_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  commitment_id uuid REFERENCES commitments(id) ON DELETE SET NULL,
  name text NOT NULL,
  amount numeric(14,2) NOT NULL CONSTRAINT overhead_schedule_amount CHECK(amount > 0),
  currency text NOT NULL CONSTRAINT overhead_schedule_currency CHECK(currency IN ('USD','ROBUX')),
  cadence text NOT NULL CONSTRAINT overhead_schedule_cadence CHECK(cadence IN ('monthly','quarterly','yearly')),
  starts_on date NOT NULL, ends_on date,
  active boolean NOT NULL DEFAULT true,
  source_evidence text NOT NULL, notes text, updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',clock_timestamp()),
  CONSTRAINT overhead_schedule_dates CHECK(ends_on IS NULL OR ends_on >= starts_on)
);
CREATE UNIQUE INDEX IF NOT EXISTS overhead_schedule_active_commitment ON overhead_schedules(commitment_id) WHERE active AND commitment_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS overhead_schedule_active_name ON overhead_schedules(project_id, lower(trim(name))) WHERE active;
CREATE OR REPLACE FUNCTION check_overhead_schedule_project() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM projects WHERE id=NEW.project_id AND is_overhead AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'Recurring overhead plans require an active Overhead project';
  END IF;
  IF NEW.commitment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM commitments WHERE id=NEW.commitment_id AND project_id=NEW.project_id AND upper(trim(currency))=NEW.currency) THEN
    RAISE EXCEPTION 'Linked commitment must belong to this Overhead project and currency';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS overhead_schedule_project_check ON overhead_schedules;
CREATE TRIGGER overhead_schedule_project_check BEFORE INSERT OR UPDATE ON overhead_schedules FOR EACH ROW EXECUTE FUNCTION check_overhead_schedule_project();

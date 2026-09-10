-- Validate before enabling constraints; fail rather than rewrite financial history.
ALTER TABLE projects ADD CONSTRAINT projects_budget_nonnegative CHECK (project_budget_amount IS NULL OR project_budget_amount >= 0);
--> statement-breakpoint
ALTER TABLE projects ADD CONSTRAINT projects_robux_budget_nonnegative CHECK (robux_budget_alloc IS NULL OR robux_budget_alloc >= 0);
--> statement-breakpoint
ALTER TABLE studios ADD CONSTRAINT studios_cap_nonnegative CHECK (overall_cap_amount IS NULL OR overall_cap_amount >= 0);
--> statement-breakpoint
ALTER TABLE commitments ADD CONSTRAINT commitments_amount_nonnegative CHECK (amount >= 0);
--> statement-breakpoint
ALTER TABLE commitments ADD CONSTRAINT commitments_status_valid CHECK (status IN ('APPROVED','PLANNED','PAID','CANCELLED'));
--> statement-breakpoint
ALTER TABLE payments ADD CONSTRAINT payments_amount_positive CHECK (amount > 0);
--> statement-breakpoint
CREATE TABLE payment_requests (
  id uuid PRIMARY KEY,
  commitment_id uuid NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

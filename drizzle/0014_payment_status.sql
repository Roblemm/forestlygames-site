ALTER TABLE payments ADD COLUMN status text NOT NULL DEFAULT 'Recorded';
UPDATE payments SET status = 'Recorded' WHERE status IS NULL;
ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('Recorded', 'Pending'));

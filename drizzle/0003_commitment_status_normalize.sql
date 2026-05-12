-- Align commitment status with workbook vocabulary (PAID, CANCELLED, APPROVED, PLANNED).
UPDATE commitments SET status = 'PAID' WHERE lower(trim(status)) IN ('fulfilled', 'paid');
UPDATE commitments SET status = 'CANCELLED' WHERE lower(trim(status)) IN ('cancelled', 'canceled');
UPDATE commitments SET status = 'PLANNED' WHERE lower(trim(status)) = 'planned';
UPDATE commitments SET status = 'APPROVED' WHERE lower(trim(status)) IN ('open', 'approved');
UPDATE commitments SET status = 'APPROVED' WHERE status NOT IN ('PAID', 'CANCELLED', 'APPROVED', 'PLANNED');
ALTER TABLE commitments ALTER COLUMN status SET DEFAULT 'APPROVED';

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "is_overhead" boolean DEFAULT false NOT NULL;
UPDATE "projects" SET "is_overhead" = true WHERE lower(trim(name)) = 'overhead costs';

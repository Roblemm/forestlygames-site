-- Re-apply / broaden project + studio corrections (idempotent).
UPDATE studios SET name = 'Forestly Games' WHERE slug = 'forestlygames';
UPDATE studios SET name = 'Moonlit Studio' WHERE slug = 'moonlit-studio';

UPDATE projects
SET name = 'Overhead costs'
WHERE lower(trim(name)) = 'head of hr';

UPDATE projects
SET status = 'Released'
WHERE lower(trim(name)) IN ('moonlight rally', 'moonlight rally')
   OR lower(trim(name)) LIKE 'moonlight%rally%';

UPDATE projects
SET status = 'Cancelled'
WHERE lower(trim(name)) IN ('sample project', 'sample project')
   OR lower(trim(name)) LIKE 'sample%project%';

UPDATE projects
SET owning_studio_id = (SELECT id FROM studios WHERE slug = 'moonlit-studio' LIMIT 1)
WHERE lower(trim(name)) IN ('sample project', 'sample project')
   OR lower(trim(name)) LIKE 'sample%project%'
   OR lower(trim(name)) LIKE 'demo %';

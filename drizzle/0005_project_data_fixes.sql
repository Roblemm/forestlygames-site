-- Re-apply / broaden project + studio corrections (idempotent).
UPDATE studios SET name = 'Forestly Games' WHERE slug = 'forestlygames';
UPDATE studios SET name = 'Moonlit Studio' WHERE slug = 'gmg';

UPDATE projects
SET name = 'Overhead costs'
WHERE lower(trim(name)) = 'head of hr';

UPDATE projects
SET status = 'Released'
WHERE lower(trim(name)) IN ('checkout wars', 'checkout war')
   OR lower(trim(name)) LIKE 'checkout%war%';

UPDATE projects
SET status = 'Cancelled'
WHERE lower(trim(name)) IN ('fight with friends', 'fight with friend')
   OR lower(trim(name)) LIKE 'fight%friend%';

UPDATE projects
SET owning_studio_id = (SELECT id FROM studios WHERE slug = 'gmg' LIMIT 1)
WHERE lower(trim(name)) IN ('fight with friends', 'fight with friend')
   OR lower(trim(name)) LIKE 'fight%friend%'
   OR lower(trim(name)) LIKE 'mad %';

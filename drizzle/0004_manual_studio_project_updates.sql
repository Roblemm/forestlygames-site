-- One-time data corrections (studio names, ownership, project labels / statuses).
UPDATE studios SET name = 'ForestlyGames' WHERE slug = 'forestlygames';
UPDATE studios SET name = 'Moonlit Studio' WHERE slug = 'gmg';

UPDATE projects SET name = 'Overhead costs' WHERE name = 'Head of HR';

UPDATE projects SET status = 'Released' WHERE name = 'Checkout Wars';
UPDATE projects SET status = 'Cancelled' WHERE name = 'Fight with Friends';

UPDATE projects
SET owning_studio_id = (SELECT id FROM studios WHERE slug = 'gmg' LIMIT 1)
WHERE name = 'Fight with Friends'
   OR name ILIKE 'Mad %';

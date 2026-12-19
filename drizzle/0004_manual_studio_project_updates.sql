-- One-time data corrections (studio names, ownership, project labels / statuses).
UPDATE studios SET name = 'ForestlyGames' WHERE slug = 'forestlygames';
UPDATE studios SET name = 'Moonlit Studio' WHERE slug = 'moonlit-studio';

UPDATE projects SET name = 'Overhead costs' WHERE name = 'Head of HR';

UPDATE projects SET status = 'Released' WHERE name = 'Moonlight Rally';
UPDATE projects SET status = 'Cancelled' WHERE name = 'Sample Project';

UPDATE projects
SET owning_studio_id = (SELECT id FROM studios WHERE slug = 'moonlit-studio' LIMIT 1)
WHERE name = 'Sample Project'
   OR name ILIKE 'Demo %';

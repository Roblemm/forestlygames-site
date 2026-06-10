-- Strike Out → ForestlyGames, Active
UPDATE projects
SET owning_studio_id = (SELECT id FROM studios WHERE slug = 'forestlygames' LIMIT 1),
    status = 'Active'
WHERE lower(trim(name)) IN ('strike out', 'strikeout');

-- Checkout Wars → Released
UPDATE projects
SET status = 'Released'
WHERE lower(trim(name)) IN ('checkout wars', 'checkout war')
   OR lower(trim(name)) LIKE 'checkout%war%';

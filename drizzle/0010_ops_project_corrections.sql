-- Sample Project → ForestlyGames, Active
UPDATE projects
SET owning_studio_id = (SELECT id FROM studios WHERE slug = 'forestlygames' LIMIT 1),
    status = 'Active'
WHERE lower(trim(name)) IN ('sample project', 'sample project');

-- Moonlight Rally → Released
UPDATE projects
SET status = 'Released'
WHERE lower(trim(name)) IN ('moonlight rally', 'moonlight rally')
   OR lower(trim(name)) LIKE 'moonlight%rally%';

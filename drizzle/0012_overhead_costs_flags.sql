UPDATE projects
SET
  is_overhead = true,
  counts_against_studio_cap = false,
  updated_at = now()
WHERE lower(trim(name)) = 'overhead costs'
  AND (is_overhead = false OR counts_against_studio_cap = true);

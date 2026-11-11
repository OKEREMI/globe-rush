-- Up Migration

-- Fair-play play checks (M6 step 2): robotic timing and impossible scores.
-- Starting values; all per country and changeable without an app update.
INSERT INTO country_config (country, version, changed_by, config)
SELECT c.country, c.version + 1, 'migration',
  jsonb_set(c.config, '{risk,play}', '{
    "robotic_rounds": 5,
    "robotic_min_moves": 60,
    "robotic_max_variation_bp": 800,
    "impossible_min_history": 5,
    "impossible_vs_best_x100": 200,
    "impossible_percentile_bp": 9990,
    "impossible_min_population": 1000
  }'::jsonb)
FROM country_config c
WHERE c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country)
  AND c.config ? 'risk' AND NOT (c.config -> 'risk' ? 'play');

-- Down Migration

DELETE FROM country_config c
WHERE changed_by = 'migration' AND c.config -> 'risk' ? 'play'
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country);

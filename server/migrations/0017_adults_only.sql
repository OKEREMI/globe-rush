-- Up Migration

-- Adults only (18+) for v1 (owner decision 2026-11-11). Under the Nigeria
-- Data Protection Act a child is anyone under 18 and their data needs
-- verified parent or guardian consent, so under-18s can't create an account.
-- The XP-only under-18 code stays and can be switched on again by lowering
-- min_age in config if the lawyer approves.
INSERT INTO country_config (country, version, changed_by, config)
SELECT c.country, c.version + 1, 'migration', jsonb_set(c.config, '{min_age}', '18')
FROM country_config c
WHERE c.country = 'NG'
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = 'NG')
  AND c.config->'min_age' IS DISTINCT FROM '18'::jsonb;

-- Down Migration

DELETE FROM country_config c
WHERE c.country = 'NG' AND changed_by = 'migration' AND c.config->'min_age' = '18'::jsonb
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = 'NG');

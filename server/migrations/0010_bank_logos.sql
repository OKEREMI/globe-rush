-- Up Migration

-- Bank logos in the app's bank picker, behind a flag that stays off until
-- the lawyer approves (owner, 2026-11-10). A new config version on top of
-- each country's latest one.
INSERT INTO country_config (country, version, changed_by, config)
SELECT c.country, c.version + 1, 'migration', jsonb_set(c.config, '{flags,bank_logos}', 'false'::jsonb)
FROM country_config c
WHERE c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country)
  AND NOT (c.config -> 'flags' ? 'bank_logos');

-- Down Migration

DELETE FROM country_config c
WHERE changed_by = 'migration'
  AND c.config -> 'flags' ? 'bank_logos'
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country);

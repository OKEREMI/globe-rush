-- Up Migration

-- Support contact shown in the app's Help screen (M7 part 2, owner
-- 2026-11-11). Per country, changeable without an app update; a WhatsApp
-- number can be added later.
INSERT INTO country_config (country, version, changed_by, config)
SELECT c.country, c.version + 1, 'migration',
  c.config || '{"support": {"email": "support@playgloberush.com", "whatsapp": null}}'::jsonb
FROM country_config c
WHERE c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country)
  AND NOT (c.config ? 'support');

-- Down Migration

DELETE FROM country_config c
WHERE changed_by = 'migration' AND c.config ? 'support'
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country);

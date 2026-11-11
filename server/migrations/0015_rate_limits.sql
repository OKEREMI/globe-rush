-- Up Migration

-- Rate limits (M6 step 4; owner approved 2026-11-11): round submits about 5
-- a minute (a round lasts 60 seconds), withdrawals 5 an hour, bank-account
-- checks 3 an hour, plus round and Daily Puzzle starts, invite claims and
-- console sign-ins. Per country, changeable without an app update.
INSERT INTO country_config (country, version, changed_by, config)
SELECT c.country, c.version + 1, 'migration',
  jsonb_set(c.config, '{rate_limits}', (c.config -> 'rate_limits') || '{
    "round_starts_per_minute": 6,
    "daily_starts_per_minute": 5,
    "referral_claims_per_hour": 5,
    "staff_logins_per_15_minutes": 20
  }'::jsonb)
FROM country_config c
WHERE c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country)
  AND c.config ? 'rate_limits' AND NOT (c.config -> 'rate_limits' ? 'round_starts_per_minute');

-- Down Migration

DELETE FROM country_config c
WHERE changed_by = 'migration' AND c.config -> 'rate_limits' ? 'round_starts_per_minute'
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country);

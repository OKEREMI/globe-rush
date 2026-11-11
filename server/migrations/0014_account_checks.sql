-- Up Migration

-- Account checks (M6 step 3; owner approved 2026-11-11).
-- Network records hold only keyed hashes of the address and of its
-- neighbourhood (IPv4 /24, IPv6 /48), never the address, and are deleted
-- after 90 days by a daily job.
CREATE TABLE network_seen (
  id        bigserial PRIMARY KEY,
  user_id   uuid NOT NULL REFERENCES users (id),
  event     text NOT NULL CHECK (event IN ('sign_up', 'sign_in', 'withdrawal')),
  ip_hash   text NOT NULL,
  net_hash  text NOT NULL,
  seen_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX network_seen_ip ON network_seen (ip_hash, seen_at);
CREATE INDEX network_seen_net ON network_seen (net_hash, event, seen_at);
CREATE INDEX network_seen_age ON network_seen (seen_at);
GRANT SELECT, INSERT, DELETE ON network_seen TO globerush_app;
GRANT USAGE ON SEQUENCE network_seen_id_seq TO globerush_app;

INSERT INTO country_config (country, version, changed_by, config)
SELECT c.country, c.version + 1, 'migration',
  jsonb_set(c.config, '{risk,accounts}', '{
    "device_farm_accounts": 4,
    "payout_claimed_by_others": 3,
    "ad_burst_rewards": 6,
    "ad_burst_minutes": 10,
    "ad_min_gap_seconds": 20,
    "referral_ring_friends": 3,
    "signup_burst_accounts": 5,
    "signup_burst_minutes": 60,
    "shared_network_accounts": 8,
    "shared_network_hours": 24,
    "network_retention_days": 90
  }'::jsonb)
FROM country_config c
WHERE c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country)
  AND c.config ? 'risk' AND NOT (c.config -> 'risk' ? 'accounts');

-- Down Migration

DELETE FROM country_config c
WHERE changed_by = 'migration' AND c.config -> 'risk' ? 'accounts'
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country);
DROP TABLE network_seen;

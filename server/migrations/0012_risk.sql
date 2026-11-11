-- Up Migration

-- Fair play (M6, prompt 12; owner approved 2026-11-11). A risk score per
-- player from their open flags. Automatic actions are only "hold" (withdrawals
-- and prize places wait for review) and "pause" (RP is withheld, play and XP
-- go on). Nobody is ever banned automatically: a person decides.

ALTER TABLE users ADD COLUMN risk_score smallint NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100);
ALTER TABLE users ADD COLUMN risk_state text NOT NULL DEFAULT 'ok' CHECK (risk_state IN ('ok', 'hold', 'pause'));
ALTER TABLE users ADD COLUMN risk_updated_at timestamptz;
CREATE INDEX users_risk ON users (risk_score DESC) WHERE risk_score > 0;

-- Each flag keeps the plain reasons a reviewer reads (never shown to players).
ALTER TABLE risk_flags ADD COLUMN reasons text[] NOT NULL DEFAULT '{}';
CREATE INDEX risk_flags_open ON risk_flags (user_id) WHERE resolved_at IS NULL;

-- Every change of score or state, with what caused it.
CREATE TABLE risk_score_changes (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id),
  old_score   smallint NOT NULL,
  new_score   smallint NOT NULL,
  old_state   text NOT NULL,
  new_state   text NOT NULL,
  trigger     text NOT NULL,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX risk_score_changes_user ON risk_score_changes (user_id, at DESC);

-- RP held back while a player is paused (or a prize while on hold). Never in
-- the ledger: credited once if a reviewer clears the player, or dropped with a
-- reason. Same reference as the ledger credit it stands in for.
CREATE TABLE withheld_credits (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users (id),
  amount           integer NOT NULL CHECK (amount > 0),
  reason           text NOT NULL,
  ref_type         text NOT NULL,
  ref_id           text NOT NULL,
  review_hours     integer NOT NULL CHECK (review_hours >= 0),
  state_at_time    text NOT NULL,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'credited', 'dropped')),
  ledger_entry_id  uuid REFERENCES ledger_entries (id),
  decided_by       text,
  decision_reason  text,
  decided_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reason, ref_type, ref_id)
);
CREATE INDEX withheld_credits_pending ON withheld_credits (user_id) WHERE status = 'pending';

GRANT SELECT, INSERT ON risk_score_changes TO globerush_app;
GRANT USAGE ON SEQUENCE risk_score_changes_id_seq TO globerush_app;
GRANT SELECT, INSERT, UPDATE ON withheld_credits TO globerush_app;

-- Settings, per country (nothing hard-coded). Network signals can add to a
-- score but never hold or pause anyone alone: in Nigeria many mobile users
-- share one public address (carrier NAT).
INSERT INTO country_config (country, version, changed_by, config)
SELECT c.country, c.version + 1, 'migration',
  c.config || '{
    "risk": {
      "hold_score": 40,
      "pause_score": 70,
      "network_signals": ["shared_network", "network_signup_burst"],
      "network_cap": 15,
      "weights": {
        "default": 20,
        "shared_payout_destination": 40,
        "multiple_accounts_on_device": 15,
        "phone_reverified_after_inactivity": 10,
        "self_referral": 20,
        "same_device_referral": 25,
        "shared_payout_referral": 40,
        "robotic_timing": 35,
        "impossible_streak": 45,
        "device_farm": 45,
        "ad_reward_burst": 30,
        "referral_ring": 45,
        "integrity_failed": 45,
        "shared_network": 10,
        "network_signup_burst": 10
      }
    },
    "rate_limits": {
      "round_submits_per_minute": 5,
      "withdrawals_per_hour": 5,
      "payout_checks_per_hour": 3
    }
  }'::jsonb
FROM country_config c
WHERE c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country)
  AND NOT (c.config ? 'risk');

-- Down Migration

DELETE FROM country_config c
WHERE changed_by = 'migration' AND c.config ? 'risk'
  AND c.version = (SELECT MAX(version) FROM country_config WHERE country = c.country);
DROP TABLE withheld_credits;
DROP TABLE risk_score_changes;
DROP INDEX risk_flags_open;
ALTER TABLE risk_flags DROP COLUMN reasons;
DROP INDEX users_risk;
ALTER TABLE users DROP COLUMN risk_updated_at;
ALTER TABLE users DROP COLUMN risk_state;
ALTER TABLE users DROP COLUMN risk_score;

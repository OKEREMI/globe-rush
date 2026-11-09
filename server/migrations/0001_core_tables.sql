-- Up Migration

-- The role globerush_app must already exist. It is the limited role the API
-- uses; migrations run as the database owner.
GRANT USAGE ON SCHEMA public TO globerush_app;

CREATE TABLE users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_encrypted  text,
  phone_hash       text UNIQUE,
  country          char(2) NOT NULL,
  birth_year       smallint,
  birth_month      smallint CHECK (birth_month BETWEEN 1 AND 12),
  adult_from       date,
  status           text NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active', 'frozen', 'banned', 'deleted')),
  wallet_frozen_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devices (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users (id),
  device_hash       text NOT NULL,
  integrity_verdict text,
  first_seen        timestamptz NOT NULL DEFAULT now(),
  last_seen         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_hash)
);
CREATE INDEX devices_device_hash_idx ON devices (device_hash);

CREATE TABLE sessions (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     uuid NOT NULL REFERENCES users (id),
  device_id                   uuid NOT NULL REFERENCES devices (id),
  refresh_token_hash          text NOT NULL UNIQUE,
  previous_refresh_token_hash text,
  rotated_at                  timestamptz,
  expires_at                  timestamptz NOT NULL,
  revoked_at                  timestamptz,
  created_at                  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_previous_hash_idx ON sessions (previous_refresh_token_hash);

CREATE TABLE ledger_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id),
  currency     text NOT NULL CHECK (currency IN ('XP', 'RP')),
  amount       bigint NOT NULL CHECK (amount <> 0),
  -- There is deliberately no ad-view reason or ref_type (CLAUDE.md Rule 1).
  reason       text NOT NULL CHECK (reason IN (
                 'round', 'streak', 'challenge', 'prize_award', 'sponsor_view',
                 'offer', 'referral', 'withdrawal', 'reversal', 'adjustment')),
  ref_type     text NOT NULL CHECK (ref_type IN (
                 'round', 'streak', 'challenge', 'prize_award', 'sponsor_view',
                 'offer', 'referral', 'withdrawal', 'ledger_entry', 'adjustment')),
  ref_id       text NOT NULL,
  reversal_of  uuid UNIQUE REFERENCES ledger_entries (id),
  available_at timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (currency, reason, ref_type, ref_id),
  CHECK ((reason = 'reversal') = (reversal_of IS NOT NULL))
);
CREATE INDEX ledger_user_currency_idx
  ON ledger_entries (user_id, currency, available_at);
CREATE INDEX ledger_user_created_idx ON ledger_entries (user_id, created_at);

CREATE FUNCTION reject_ledger_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_no_update_delete
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION reject_ledger_change();
CREATE TRIGGER ledger_no_truncate
  BEFORE TRUNCATE ON ledger_entries
  FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_change();

-- CLAUDE.md Rule 5: no RP rows at all unless the user is an adult.
CREATE FUNCTION reject_minor_rp() RETURNS trigger AS $$
BEGIN
  IF NEW.currency = 'RP' AND NOT EXISTS (
    SELECT 1 FROM users
    WHERE id = NEW.user_id AND adult_from <= (now() AT TIME ZONE 'UTC')::date
  ) THEN
    RAISE EXCEPTION 'RP cannot be written for a non-adult user';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_no_minor_rp
  BEFORE INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION reject_minor_rp();

CREATE TABLE country_config (
  country    char(2) NOT NULL,
  version    integer NOT NULL CHECK (version > 0),
  config     jsonb NOT NULL,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country, version)
);

CREATE TABLE risk_flags (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id),
  signal      text NOT NULL,
  score       integer NOT NULL DEFAULT 0,
  details     jsonb NOT NULL DEFAULT '{}',
  resolved_by text,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX risk_flags_user_idx ON risk_flags (user_id);

CREATE TABLE audit_log (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor     text NOT NULL,
  action    text NOT NULL,
  entity    text NOT NULL,
  entity_id text NOT NULL,
  before    jsonb,
  after     jsonb,
  at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_consents (
  user_id     uuid NOT NULL REFERENCES users (id),
  document    text NOT NULL,
  version     text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, document, version)
);

GRANT SELECT, INSERT, UPDATE ON users, devices, sessions, risk_flags TO globerush_app;
GRANT SELECT, INSERT ON ledger_entries, country_config, audit_log, user_consents TO globerush_app;

-- Down Migration

DROP TABLE user_consents;
DROP TABLE audit_log;
DROP TABLE risk_flags;
DROP TABLE country_config;
DROP TABLE ledger_entries;
DROP FUNCTION reject_minor_rp();
DROP FUNCTION reject_ledger_change();
DROP TABLE sessions;
DROP TABLE devices;
DROP TABLE users;

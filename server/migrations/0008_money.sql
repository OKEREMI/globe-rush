-- Up Migration

-- Staff logins with an authenticator code replace the shared token (T13).
CREATE TABLE staff_users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email            text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash    text NOT NULL,
  totp_secret      text NOT NULL,
  role             text NOT NULL CHECK (role IN ('viewer', 'reviewer', 'admin')),
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  failed_logins    smallint NOT NULL DEFAULT 0,
  locked_until     timestamptz,
  last_totp_step   bigint,
  last_login_at    timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id     uuid NOT NULL REFERENCES staff_users (id),
  token_hash   text NOT NULL UNIQUE,
  csrf_token   text NOT NULL,
  totp_passed  boolean NOT NULL DEFAULT false,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Legal name for bank payouts (S12) and the BVN/NIN hook (S2).
CREATE TABLE user_identity (
  user_id          uuid PRIMARY KEY REFERENCES users (id),
  legal_name       text,
  id_check_status  text NOT NULL DEFAULT 'none' CHECK (id_check_status IN ('none', 'pending', 'passed', 'failed')),
  id_checked_at    timestamptz,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- Where a payout goes (B8). Account numbers are encrypted.
CREATE TABLE payout_destinations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users (id),
  method          text NOT NULL CHECK (method IN ('bank', 'airtime')),
  bank_code       text,
  bank_name       text,
  account_number  text,
  account_last4   text,
  details_hash    text NOT NULL,
  resolved_name   text,
  name_match      boolean,
  status          text NOT NULL DEFAULT 'verified' CHECK (status IN ('verified', 'rejected', 'removed')),
  verified_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (method <> 'bank' OR (bank_code IS NOT NULL AND account_number IS NOT NULL))
);
-- One payout account can't serve two players (one account per destination).
CREATE UNIQUE INDEX payout_destinations_details_idx ON payout_destinations (details_hash) WHERE status <> 'removed';
CREATE INDEX payout_destinations_user_idx ON payout_destinations (user_id);

-- Withdrawals (B7). The debit is written at request time; a failed, rejected
-- or cancelled withdrawal gets a reversal entry. payout_reference is made once
-- and reused on every retry, so a payout is never sent twice.
CREATE TABLE withdrawals (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL REFERENCES users (id),
  idempotency_key       text NOT NULL,
  method                text NOT NULL CHECK (method IN ('bank', 'airtime')),
  destination_id        uuid NOT NULL REFERENCES payout_destinations (id),
  amount_rp             integer NOT NULL CHECK (amount_rp > 0),
  amount_kobo           bigint NOT NULL CHECK (amount_kobo > 0),
  fee_kobo              bigint NOT NULL DEFAULT 0 CHECK (fee_kobo >= 0),
  rate_rp               integer NOT NULL CHECK (rate_rp > 0),
  rate_kobo             integer NOT NULL CHECK (rate_kobo > 0),
  payout_reference      text NOT NULL UNIQUE,
  provider              text NOT NULL,
  provider_transfer_id  text,
  debit_entry_id        uuid NOT NULL REFERENCES ledger_entries (id),
  status                text NOT NULL DEFAULT 'in_review' CHECK (status IN (
                          'in_review', 'held', 'approved', 'sending', 'sent', 'paid',
                          'failed', 'rejected', 'cancelled')),
  hold_until            timestamptz,
  reviewer_id           uuid REFERENCES staff_users (id),
  reason                text,
  attempts              smallint NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX withdrawals_status_idx ON withdrawals (status, created_at);
CREATE INDEX withdrawals_user_idx ON withdrawals (user_id, created_at);

-- Sponsor prize pools (prompt 3b). sponsors exists since M4.
CREATE TABLE prize_pools (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsor_id     uuid NOT NULL REFERENCES sponsors (id),
  country        char(2) NOT NULL,
  mode           text NOT NULL CHECK (mode IN ('daily', 'quick')),
  quick_method   text NOT NULL DEFAULT 'best_round' CHECK (quick_method IN ('best_round', 'weekly_total')),
  title          text NOT NULL,
  rules          text NOT NULL,
  period_start   timestamptz NOT NULL,
  period_end     timestamptz NOT NULL,
  total_rp       integer NOT NULL CHECK (total_rp > 0),
  winners_count  integer NOT NULL CHECK (winners_count > 0),
  payout_split   jsonb NOT NULL,
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'settling', 'settled', 'cancelled')),
  settled_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (period_end > period_start)
);

CREATE TABLE prize_awards (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id     uuid NOT NULL REFERENCES prize_pools (id),
  user_id     uuid NOT NULL REFERENCES users (id),
  rank        integer NOT NULL CHECK (rank > 0),
  score       integer NOT NULL,
  reached_at  timestamptz NOT NULL,
  rp_amount   integer NOT NULL CHECK (rp_amount > 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pool_id, user_id),
  UNIQUE (pool_id, rank)
);

-- Referrals (E10), behind the `referrals` flag.
CREATE TABLE referral_codes (
  user_id    uuid PRIMARY KEY REFERENCES users (id),
  code       text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE referrals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id   uuid NOT NULL REFERENCES users (id),
  referred_id   uuid NOT NULL UNIQUE REFERENCES users (id),
  source        text NOT NULL CHECK (source IN ('link', 'code')),
  status        text NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'qualified', 'paid', 'blocked')),
  play_days     smallint NOT NULL DEFAULT 0,
  block_reason  text,
  qualified_at  timestamptz,
  paid_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (referrer_id <> referred_id)
);
CREATE INDEX referrals_referrer_idx ON referrals (referrer_id, created_at);

-- Income, for the payout limit (40% of ad income; sponsor money separate).
CREATE TABLE ad_revenue_daily (
  day                date NOT NULL,
  network            text NOT NULL,
  country            char(2) NOT NULL,
  amount_usd_micros  bigint NOT NULL CHECK (amount_usd_micros >= 0),
  usd_to_kobo        integer NOT NULL CHECK (usd_to_kobo > 0),
  entered_by         uuid NOT NULL REFERENCES staff_users (id),
  entered_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, network, country)
);

CREATE TABLE sponsor_payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsor_id   uuid NOT NULL REFERENCES sponsors (id),
  amount_kobo  bigint NOT NULL CHECK (amount_kobo > 0),
  received_on  date NOT NULL,
  reference    text NOT NULL,
  entered_by   uuid NOT NULL REFERENCES staff_users (id),
  entered_at   timestamptz NOT NULL DEFAULT now()
);

-- Manual point corrections; above a set amount a second admin approves.
CREATE TABLE adjustment_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users (id),
  amount_rp     integer NOT NULL CHECK (amount_rp <> 0),
  reason        text NOT NULL,
  requested_by  uuid NOT NULL REFERENCES staff_users (id),
  approved_by   uuid REFERENCES staff_users (id),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'declined')),
  entry_id      uuid REFERENCES ledger_entries (id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  decided_at    timestamptz,
  CHECK (approved_by IS NULL OR approved_by <> requested_by)
);

-- Background jobs (G27): pg-boss keeps its tables in this schema.
CREATE SCHEMA IF NOT EXISTS pgboss;
GRANT USAGE, CREATE ON SCHEMA pgboss TO globerush_app;

GRANT SELECT, INSERT, UPDATE ON staff_users, staff_sessions, user_identity, payout_destinations,
  withdrawals, prize_pools, referral_codes, referrals, ad_revenue_daily, adjustment_requests
  TO globerush_app;
GRANT SELECT, INSERT ON prize_awards, sponsor_payments TO globerush_app;

-- Nigeria config version 6: referrals, payout fees, review settings, invite timing.
INSERT INTO country_config (country, version, changed_by, config)
SELECT 'NG', 6, 'migration',
  config || '{
    "referral_reward_kobo": 100000,
    "referral_welcome_kobo": 20000,
    "referral_monthly_cap": 10,
    "referral_play_days": 3,
    "payout_fees_kobo": {"bank": 0, "airtime": 0},
    "adjustment_second_approver_rp": 1000,
    "invite_min_account_days": 2,
    "invite_every_days": 3
  }'::jsonb
FROM country_config WHERE country = 'NG' AND version = 5;

-- Down Migration

DELETE FROM country_config WHERE country = 'NG' AND version = 6;
DROP SCHEMA IF EXISTS pgboss CASCADE;
DROP TABLE adjustment_requests;
DROP TABLE sponsor_payments;
DROP TABLE ad_revenue_daily;
DROP TABLE referrals;
DROP TABLE referral_codes;
DROP TABLE prize_awards;
DROP TABLE prize_pools;
DROP TABLE withdrawals;
DROP TABLE payout_destinations;
DROP TABLE user_identity;
DROP TABLE staff_sessions;
DROP TABLE staff_users;

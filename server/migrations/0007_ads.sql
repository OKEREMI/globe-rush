-- Up Migration

-- Rewarded videos (AdMob) give boosts or continues only. Nothing here may
-- reach ledger_entries (CLAUDE.md Rule 1); the ledger's ref_type CHECK has no
-- ad-view value.
CREATE TABLE ad_views (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users (id),
  device_id       uuid REFERENCES devices (id),
  token           text NOT NULL UNIQUE,
  network         text NOT NULL CHECK (network IN ('admob')),
  reward_type     text NOT NULL CHECK (reward_type IN ('boost', 'cosmetic')),
  reward_id       text NOT NULL,
  seed            char(16) REFERENCES round_seeds (seed),
  status          text NOT NULL DEFAULT 'issued'
                    CHECK (status IN ('issued', 'verified', 'rejected', 'expired')),
  reject_reason   text,
  provider_txn_id text UNIQUE,
  ad_unit         text,
  local_day       date NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,
  verified_at     timestamptz,
  -- A continue video belongs to one round and can't be saved for later.
  CHECK ((reward_id = 'continue') = (seed IS NOT NULL))
);
CREATE INDEX ad_views_user_day_idx ON ad_views (user_id, local_day);

CREATE TABLE boosts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users (id),
  type              text NOT NULL CHECK (type IN ('plus_seconds', 'hint', 'streak_save')),
  source_ad_view_id uuid NOT NULL UNIQUE REFERENCES ad_views (id),
  granted_at        timestamptz NOT NULL DEFAULT now(),
  consumed_at       timestamptz,
  consumed_seed     char(16) REFERENCES round_seeds (seed),
  consumed_day      date
);
CREATE INDEX boosts_user_unused_idx ON boosts (user_id, type) WHERE consumed_at IS NULL;

-- A saved day keeps the streak but adds nothing to it and pays nothing.
CREATE TABLE streak_saves (
  user_id    uuid NOT NULL REFERENCES users (id),
  day        date NOT NULL,
  boost_id   uuid NOT NULL UNIQUE REFERENCES boosts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

-- Direct sponsor deals (flag sponsored_videos, off). Played in our own player.
CREATE TABLE sponsors (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  logo_url   text,
  contact    text,
  notes      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sponsor_campaigns (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsor_id          uuid NOT NULL REFERENCES sponsors (id),
  country             char(2) NOT NULL,
  placement           text NOT NULL CHECK (placement IN ('continue', 'rp_offer')),
  video_url           text NOT NULL,
  video_ms            integer NOT NULL CHECK (video_ms > 0),
  rp_per_view         integer NOT NULL DEFAULT 0 CHECK (rp_per_view >= 0),
  price_per_view_kobo integer NOT NULL DEFAULT 0 CHECK (price_per_view_kobo >= 0),
  daily_cap_per_user  integer NOT NULL CHECK (daily_cap_per_user > 0),
  budget_views        integer NOT NULL CHECK (budget_views >= 0),
  views_used          integer NOT NULL DEFAULT 0 CHECK (views_used >= 0),
  budget_rp           integer NOT NULL DEFAULT 0 CHECK (budget_rp >= 0),
  spent_rp            integer NOT NULL DEFAULT 0 CHECK (spent_rp >= 0),
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'paused', 'ended')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  -- A continue video gives lives only, never RP.
  CHECK (placement <> 'continue' OR rp_per_view = 0),
  CHECK (views_used <= budget_views)
);

CREATE TABLE sponsor_video_views (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id  uuid NOT NULL REFERENCES sponsor_campaigns (id),
  user_id      uuid NOT NULL REFERENCES users (id),
  token        text NOT NULL UNIQUE,
  purpose      text NOT NULL CHECK (purpose IN ('continue', 'rp_offer')),
  seed         char(16) REFERENCES round_seeds (seed),
  local_day    date NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  status       text NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'completed', 'rejected')),
  CHECK ((purpose = 'continue') = (seed IS NOT NULL))
);
CREATE INDEX sponsor_views_user_day_idx ON sponsor_video_views (user_id, local_day);

-- Lives are copied onto the seed when it is issued (decision G23). Seeds
-- issued before this migration have none and verify as before.
ALTER TABLE round_seeds
  ADD COLUMN lives smallint CHECK (lives > 0),
  ADD COLUMN continue_lives smallint CHECK (continue_lives >= 0),
  ADD COLUMN max_continues smallint CHECK (max_continues >= 0);

-- A continued round earns RP and rank from its score at Game Over only.
ALTER TABLE rounds
  ADD COLUMN continues smallint NOT NULL DEFAULT 0 CHECK (continues >= 0),
  ADD COLUMN game_over_move integer,
  ADD COLUMN ranked_score integer;

-- One continue per round. offered_at is when Game Over began (server clock).
CREATE TABLE round_continues (
  seed            char(16) PRIMARY KEY REFERENCES round_seeds (seed),
  user_id         uuid NOT NULL REFERENCES users (id),
  ad_view_id      uuid UNIQUE REFERENCES ad_views (id),
  sponsor_view_id uuid UNIQUE REFERENCES sponsor_video_views (id),
  lives_added     smallint NOT NULL CHECK (lives_added > 0),
  offered_at      timestamptz NOT NULL,
  continued_at    timestamptz,
  CHECK (ad_view_id IS NULL OR sponsor_view_id IS NULL)
);

-- Every provider callback, accepted or not (Rule 3). Append-only.
CREATE TABLE callback_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider        text NOT NULL,
  received_at     timestamptz NOT NULL DEFAULT now(),
  query           text NOT NULL,
  key_id          text,
  provider_txn_id text,
  ad_view_id      uuid REFERENCES ad_views (id),
  outcome         text NOT NULL CHECK (outcome IN ('accepted', 'duplicate', 'rejected', 'error', 'ping')),
  reason          text
);
CREATE INDEX callback_log_received_idx ON callback_log (received_at);

CREATE FUNCTION reject_callback_log_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'callback_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER callback_log_no_update_delete
  BEFORE UPDATE OR DELETE ON callback_log
  FOR EACH ROW EXECUTE FUNCTION reject_callback_log_change();
CREATE TRIGGER callback_log_no_truncate
  BEFORE TRUNCATE ON callback_log
  FOR EACH STATEMENT EXECUTE FUNCTION reject_callback_log_change();

GRANT SELECT, INSERT, UPDATE ON ad_views, boosts, round_continues, sponsor_video_views TO globerush_app;
GRANT SELECT, INSERT, UPDATE ON sponsors, sponsor_campaigns TO globerush_app;
GRANT SELECT, INSERT ON streak_saves, callback_log TO globerush_app;

-- Nigeria config version 5: boosts, lives, continues and interstitials.
INSERT INTO country_config (country, version, changed_by, config)
SELECT 'NG', 5, 'migration',
  config || '{
    "boost_types": ["plus_seconds", "hint", "streak_save", "continue"],
    "boost_rules": {"inventory_max": 3, "open_tokens_max": 2, "token_ttl_minutes": 60,
                    "streak_save_every_days": 7, "ssv_max_age_minutes": 60},
    "lives_per_round": 3,
    "continue_lives": 2,
    "max_continues_per_round": 1,
    "continue_max_pause_ms": 180000,
    "interstitial_cap": 6,
    "calm_mode_interstitial_cap": 2,
    "interstitial_every_n_rounds": 3,
    "interstitial_first_rounds_free": 3
  }'::jsonb
FROM country_config WHERE country = 'NG' AND version = 4;

-- Down Migration

DELETE FROM country_config WHERE country = 'NG' AND version = 5;
DROP TABLE callback_log;
DROP FUNCTION reject_callback_log_change();
DROP TABLE round_continues;
ALTER TABLE rounds DROP COLUMN continues, DROP COLUMN game_over_move, DROP COLUMN ranked_score;
ALTER TABLE round_seeds DROP COLUMN lives, DROP COLUMN continue_lives, DROP COLUMN max_continues;
DROP TABLE sponsor_video_views;
DROP TABLE sponsor_campaigns;
DROP TABLE sponsors;
DROP TABLE streak_saves;
DROP TABLE boosts;
DROP TABLE ad_views;

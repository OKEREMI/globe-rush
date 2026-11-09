-- Up Migration

CREATE TABLE user_settings (
  user_id    uuid PRIMARY KEY REFERENCES users (id),
  large_text boolean NOT NULL DEFAULT false,
  calm_mode  boolean NOT NULL DEFAULT false,
  sound      boolean NOT NULL DEFAULT true,
  haptics    boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE analytics_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id),
  name        text NOT NULL,
  props       jsonb NOT NULL DEFAULT '{}',
  client_at   timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analytics_events_user_day_idx ON analytics_events (user_id, client_at);

-- D1, D7 and D30 retention: share of each signup day's players seen again.
CREATE VIEW metrics_retention AS
WITH cohorts AS (
  SELECT id AS user_id, (created_at AT TIME ZONE 'UTC')::date AS cohort FROM users
), active AS (
  SELECT DISTINCT user_id, (client_at AT TIME ZONE 'UTC')::date AS day FROM analytics_events
)
SELECT c.cohort,
       COUNT(DISTINCT c.user_id)::int AS players,
       COUNT(DISTINCT a.user_id) FILTER (WHERE a.day = c.cohort + 1)::int AS d1,
       COUNT(DISTINCT a.user_id) FILTER (WHERE a.day = c.cohort + 7)::int AS d7,
       COUNT(DISTINCT a.user_id) FILTER (WHERE a.day = c.cohort + 30)::int AS d30
FROM cohorts c LEFT JOIN active a ON a.user_id = c.user_id
GROUP BY c.cohort;

GRANT SELECT, INSERT, UPDATE ON user_settings TO globerush_app;
GRANT SELECT, INSERT ON analytics_events TO globerush_app;
GRANT SELECT ON metrics_retention TO globerush_app;

-- Nigeria config version 4: display name rules.
INSERT INTO country_config (country, version, changed_by, config)
SELECT 'NG', 4, 'migration',
  config || '{"display_names": {"min_length": 3, "max_length": 20, "max_digit_run": 4,
    "blocked_words": ["admin", "support", "moderator", "staff", "globerush", "globe rush", "fuck", "shit", "bitch", "bastard", "asshole"]}}'::jsonb
FROM country_config WHERE country = 'NG' AND version = 3;

-- Down Migration

DELETE FROM country_config WHERE country = 'NG' AND version = 4;
DROP VIEW metrics_retention;
DROP TABLE analytics_events;
DROP TABLE user_settings;

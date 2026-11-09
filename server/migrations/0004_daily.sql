-- Up Migration

-- Must stay identical to shared/puzzle-rules/v2.json (a test checks this).
INSERT INTO puzzle_rules (version, generator, rules, changed_by)
VALUES (2, 1, $rules$
{
  "rules_version": 2,
  "generator": 1,
  "round": { "quick_ms": 60000, "max_items": 80, "progress_set": 6, "wrong_lockout_ms": 1500 },
  "daily": { "items": 15, "per_type": 5, "level_min": 3, "level_max": 8, "wrong_penalty_ms": 10000 },
  "levels": { "min": 1, "max": 10, "up_after_correct": 3, "down_after_wrong": 2, "max_shift": 2 },
  "scoring": { "base": 50, "base_per_level": 10, "speed_bonus_bp": 5000, "combo_step_bp": 1000, "combo_max": 5 },
  "stars": { "two_accuracy_bp": 8000, "three_accuracy_bp": 9000 },
  "rating": {
    "start_x100": 90000, "min_x100": 75000, "max_x100": 175000,
    "level_origin_x100": 80000, "level_step_x100": 10000,
    "target_bp": 6500, "k_new": 100, "k_settled": 40, "new_rounds": 10
  },
  "what_comes_next": [
    { "levels": [1, 2], "tiles": 4, "options": 3, "target_ms": 3000, "rule_sets": [["repeat"]] },
    { "levels": [3, 4], "tiles": 5, "options": 3, "target_ms": 3500, "rule_sets": [["cycle3"], ["count"]] },
    { "levels": [5, 6], "tiles": 5, "options": 4, "target_ms": 4000, "rule_sets": [["rotation"], ["size"]] },
    { "levels": [7, 8], "tiles": 6, "options": 4, "target_ms": 5000,
      "rule_sets": [["cycle3", "size"], ["cycle3", "count_cycle"], ["rotation", "size"], ["rotation", "count_cycle"], ["size", "count_cycle"]] },
    { "levels": [9, 10], "tiles": 6, "options": 4, "target_ms": 6000, "rule_sets": [["skip5", "size"], ["skip5", "count_cycle"]] }
  ],
  "number_balance": [
    { "levels": [1, 2], "display": "dots", "forms": ["a+_"], "max": 5, "tray": 3, "target_ms": 3000 },
    { "levels": [3, 4], "display": "digits", "forms": ["a+_"], "max": 10, "tray": 4, "target_ms": 3500 },
    { "levels": [5, 6], "display": "digits", "forms": ["_+_"], "max": 20, "tray": 5, "target_ms": 4500 },
    { "levels": [7, 8], "display": "digits", "forms": ["_+_", "_-_"], "max": 50, "tray": 5, "target_ms": 5500 },
    { "levels": [9, 10], "display": "digits", "forms": ["_*m+_", "_*_+_"], "max": 100, "tray": 6, "target_ms": 7000 }
  ],
  "rotate_fit": [
    { "levels": [1, 2], "grid": 4, "options": 3, "rotation": "none", "pieces": 1, "piece_min": 3, "piece_max": 3, "distractors": ["different"], "target_ms": 2500 },
    { "levels": [3, 4], "grid": 4, "options": 3, "rotation": "quarter_half", "pieces": 1, "piece_min": 3, "piece_max": 4, "distractors": ["different"], "target_ms": 3000 },
    { "levels": [5, 6], "grid": 4, "options": 4, "rotation": "any", "pieces": 1, "piece_min": 4, "piece_max": 4, "distractors": ["mirror", "different"], "target_ms": 4000 },
    { "levels": [7, 8], "grid": 4, "options": 4, "rotation": "player", "pieces": 1, "piece_min": 4, "piece_max": 5, "distractors": ["mirror", "one_off", "different"], "target_ms": 5000 },
    { "levels": [9, 10], "grid": 5, "options": 4, "rotation": "player", "pieces": 2, "piece_min": 4, "piece_max": 4, "distractors": ["mirror", "one_off", "wrong_size", "different"], "target_ms": 6000 }
  ]
}
$rules$::jsonb, 'migration');

-- Null until players can choose a name in M7; boards show a generated one.
ALTER TABLE users ADD COLUMN display_name text;

CREATE TABLE daily_puzzles (
  date          date PRIMARY KEY,
  number        integer NOT NULL UNIQUE,
  seed          char(16) NOT NULL,
  generator     integer NOT NULL,
  rules_version integer NOT NULL REFERENCES puzzle_rules (version),
  created_at    timestamptz NOT NULL DEFAULT now(),
  replaced_by   text
);

CREATE TABLE daily_attempts (
  user_id      uuid NOT NULL REFERENCES users (id),
  date         date NOT NULL REFERENCES daily_puzzles (date),
  country      char(2) NOT NULL,
  started_at   timestamptz NOT NULL,
  submitted_at timestamptz,
  status       text NOT NULL DEFAULT 'open'
               CHECK (status IN ('open', 'finished', 'rejected', 'expired')),
  reject_reason text,
  moves        jsonb,
  payload_hash text,
  time_ms      integer,
  rank_time_ms integer,
  correct      integer,
  wrong        integer,
  grid         jsonb,
  xp           integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);
CREATE INDEX daily_attempts_board_idx
  ON daily_attempts (date, rank_time_ms, submitted_at) WHERE status = 'finished';

CREATE TABLE streaks (
  user_id          uuid PRIMARY KEY REFERENCES users (id),
  current          integer NOT NULL DEFAULT 0,
  longest          integer NOT NULL DEFAULT 0,
  last_played_date date
);

CREATE TABLE daily_challenges (
  country    char(2) NOT NULL,
  local_date date NOT NULL,
  challenges jsonb NOT NULL,
  PRIMARY KEY (country, local_date)
);

CREATE TABLE challenge_progress (
  user_id       uuid NOT NULL REFERENCES users (id),
  local_date    date NOT NULL,
  challenge_key text NOT NULL,
  progress      integer NOT NULL DEFAULT 0,
  target        integer NOT NULL,
  completed_at  timestamptz,
  PRIMARY KEY (user_id, local_date, challenge_key)
);

CREATE INDEX rounds_weekly_idx ON rounds (server_received_at) WHERE status = 'verified';

GRANT SELECT, INSERT, UPDATE ON daily_puzzles, daily_attempts, streaks, challenge_progress TO globerush_app;
GRANT SELECT, INSERT ON daily_challenges TO globerush_app;

-- Nigeria config version 3: Daily Puzzle, streak and challenge settings.
INSERT INTO country_config (country, version, changed_by, config)
SELECT 'NG', 3, 'migration',
  config
  || '{"daily": {"time_slack_ms": 15000, "grace_ms": 600000, "days_ahead": 7},
       "challenges_per_day": 3,
       "challenge_pool": [{"key":"play_rounds","target":3},{"key":"correct_answers","target":30},{"key":"reach_combo","target":5},{"key":"star_round","target":2},{"key":"finish_daily","target":1}],
       "leaderboards": {"weekly_method": "best_round"},
       "share_url": "https://play.google.com/store/apps/details?id=com.globerush.app"}'::jsonb
  || jsonb_build_object('rewards', config->'rewards' || '{"daily_xp_base": 20, "daily_xp_per_correct": 2,
       "streak_xp": 5, "streak_xp_max_days": 7, "streak_rp": 5, "streak_rp_min_days": 2,
       "challenge_xp": 15, "challenge_rp": 5}'::jsonb)
FROM country_config WHERE country = 'NG' AND version = 2;

-- Down Migration

DELETE FROM country_config WHERE country = 'NG' AND version = 3;
DROP INDEX rounds_weekly_idx;
DROP TABLE challenge_progress;
DROP TABLE daily_challenges;
DROP TABLE streaks;
DROP TABLE daily_attempts;
DROP TABLE daily_puzzles;
ALTER TABLE users DROP COLUMN display_name;
DELETE FROM puzzle_rules WHERE version = 2;

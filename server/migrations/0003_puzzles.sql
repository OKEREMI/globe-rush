-- Up Migration

CREATE TABLE puzzle_rules (
  version    integer PRIMARY KEY CHECK (version > 0),
  generator  integer NOT NULL CHECK (generator > 0),
  rules      jsonb NOT NULL,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

-- Must stay identical to shared/puzzle-rules/v1.json (a test checks this).
INSERT INTO puzzle_rules (version, generator, rules, changed_by)
VALUES (1, 1, $rules$
{
  "rules_version": 1,
  "generator": 1,
  "round": { "quick_ms": 60000, "max_items": 80, "progress_set": 6, "wrong_lockout_ms": 1500 },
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

CREATE TABLE round_seeds (
  seed          char(16) PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users (id),
  puzzle_type   text NOT NULL,
  start_level   smallint NOT NULL,
  generator     integer NOT NULL,
  rules_version integer NOT NULL REFERENCES puzzle_rules (version),
  offline       boolean NOT NULL,
  issued_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  used_at       timestamptz
);
CREATE INDEX round_seeds_outstanding_idx ON round_seeds (user_id) WHERE used_at IS NULL AND offline;

CREATE TABLE rounds (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users (id),
  seed               char(16) NOT NULL UNIQUE REFERENCES round_seeds (seed),
  puzzle_type        text NOT NULL,
  mode               text NOT NULL DEFAULT 'quick' CHECK (mode IN ('quick')),
  generator          integer NOT NULL,
  rules_version      integer NOT NULL REFERENCES puzzle_rules (version),
  start_level        smallint NOT NULL,
  moves              jsonb NOT NULL,
  boosts_used        jsonb NOT NULL DEFAULT '[]',
  payload_hash       text NOT NULL,
  played_offline     boolean NOT NULL,
  client_started_ms  bigint,
  client_ended_ms    bigint,
  monotonic_ms       bigint,
  server_received_at timestamptz NOT NULL DEFAULT now(),
  status             text NOT NULL CHECK (status IN ('verified', 'rejected')),
  reject_reason      text,
  server_score       integer NOT NULL DEFAULT 0,
  correct            integer NOT NULL DEFAULT 0,
  attempted          integer NOT NULL DEFAULT 0,
  accuracy_bp        integer NOT NULL DEFAULT 0,
  best_combo         integer NOT NULL DEFAULT 0,
  stars              smallint NOT NULL DEFAULT 0,
  xp                 integer NOT NULL DEFAULT 0,
  new_best           boolean NOT NULL DEFAULT false,
  CHECK ((status = 'rejected') = (reject_reason IS NOT NULL))
);
CREATE INDEX rounds_user_best_idx ON rounds (user_id, server_score) WHERE status = 'verified';

CREATE TABLE skill_ratings (
  user_id       uuid NOT NULL REFERENCES users (id),
  puzzle_type   text NOT NULL,
  rating_x100   integer NOT NULL,
  rounds_played integer NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, puzzle_type)
);

GRANT SELECT, INSERT ON puzzle_rules, rounds TO globerush_app;
GRANT SELECT, INSERT, UPDATE ON round_seeds, skill_ratings TO globerush_app;

-- Nigeria config version 2: per-type switches, offline limits and starting XP.
INSERT INTO country_config (country, version, changed_by, config)
SELECT 'NG', 2, 'migration',
  config
  || '{"puzzle_types": {"what_comes_next": true, "number_balance": true, "rotate_fit": true},
       "offline_seed_ttl_days": 14, "offline_clock_tolerance_ms": 5000,
       "min_generator_version": 1}'::jsonb
  || jsonb_build_object('rewards', config->'rewards' || '{"xp_per_round": 10, "xp_per_correct": 2,
       "xp_round_cap": 60, "xp_min_correct": 1, "level_curve": [100, 250, 450, 700, 1000, 1350, 1750, 2200, 2700, 3250, 3850, 4500, 5200, 5950, 6750, 7600, 8500, 9450, 10450, 11500, 12600, 13750, 14950, 16200, 17500, 18850, 20250, 21700, 23200, 24750, 26350, 28000, 29700, 31450, 33250, 35100, 37000, 38950, 40950, 43000, 45100, 47250, 49450, 51700, 54000, 56350, 58750, 61200, 63700]}'::jsonb)
FROM country_config WHERE country = 'NG' AND version = 1;

-- Down Migration

DELETE FROM country_config WHERE country = 'NG' AND version = 2;
DROP TABLE skill_ratings;
DROP TABLE rounds;
DROP TABLE round_seeds;
DROP TABLE puzzle_rules;

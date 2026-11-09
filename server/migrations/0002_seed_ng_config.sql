-- Up Migration

-- Nigeria's first config. A null value is an open decision (TBD_ placeholders
-- in CLAUDE.md, or a reward amount nobody has set): nothing is paid from it.
INSERT INTO country_config (country, version, changed_by, config) VALUES ('NG', 1, 'migration', '{
  "currency": "NGN",
  "timezone": "Africa/Lagos",
  "min_age": null,
  "phone_reverify_inactive_days": 90,
  "rp_to_minor_unit_rate": null,
  "min_payout": { "bank": null, "airtime": null },
  "daily_rp_cap": 300,
  "daily_rewarded_views": 10,
  "boost_types": ["plus_10_seconds", "hint", "streak_save"],
  "boost_plus_seconds": 10,
  "review_window_hours": 24,
  "first_withdrawal_hold_hours": 72,
  "offerwall_share": null,
  "payout_providers": { "bank": "flutterwave", "airtime": "flutterwave" },
  "identity_check_min_kobo": null,
  "risk_thresholds": {},
  "fair_play": { "min_reaction_ms": 150, "round_tolerance_ms": 2000 },
  "ad_free_pass_price": null,
  "payout_guardrail_pct": 40,
  "calm_mode_interstitial_cap": null,
  "interstitial_cap": null,
  "banner_cap": null,
  "preload_ads_on_wifi_only": true,
  "offline_seed_limit": 20,
  "rewards": {
    "xp_per_round": null,
    "rp_per_round": null,
    "streak_xp": null,
    "streak_rp": null,
    "challenge_xp": null,
    "challenge_rp": null,
    "referral_bonus_rp": null,
    "level_curve": null
  },
  "flags": {
    "offerwall": false,
    "referrals": false,
    "ad_free_pass": false,
    "sponsored_videos": false,
    "live_arena": false,
    "squads": false,
    "kids_mode": false
  }
}'::jsonb);

-- Down Migration

-- country_config keeps its version history; only remove the seed row.
DELETE FROM country_config WHERE country = 'NG' AND version = 1;

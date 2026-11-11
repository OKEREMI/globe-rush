type NullableNumber = number | null;

export type WeeklyRankMethod = 'best_round' | 'weekly_total';

export interface CountryConfig {
  currency: string;
  timezone: string;
  min_age: NullableNumber;
  phone_reverify_inactive_days: number;
  rp_to_minor_unit_rate: { rp: number; minor_units: number } | null;
  min_payout: { bank: NullableNumber; airtime: NullableNumber };
  daily_rp_cap: number;
  daily_rewarded_views: number;
  boost_types: string[];
  boost_plus_seconds: number;
  boost_rules: {
    inventory_max: number;
    open_tokens_max: number;
    token_ttl_minutes: number;
    streak_save_every_days: number;
    ssv_max_age_minutes: number;
  };
  lives_per_round: number;
  continue_lives: number;
  max_continues_per_round: number;
  continue_max_pause_ms: number;
  interstitial_every_n_rounds: number;
  interstitial_first_rounds_free: number;
  referral_reward_kobo: number;
  referral_welcome_kobo: number;
  referral_monthly_cap: number;
  referral_play_days: number;
  payout_fees_kobo: { bank: number; airtime: number };
  adjustment_second_approver_rp: number;
  invite_min_account_days: number;
  invite_every_days: number;
  review_window_hours: number;
  first_withdrawal_hold_hours: number;
  offerwall_share: NullableNumber;
  payout_providers: { bank: string; airtime: string };
  identity_check_min_kobo: NullableNumber;
  risk_thresholds: Record<string, number>;
  fair_play: { min_reaction_ms: number; round_tolerance_ms: number };
  /** Fair play (M6): thresholds and a weight per risk signal. */
  risk: {
    hold_score: number;
    pause_score: number;
    /** Signals that can add to a score but never hold or pause anyone alone (carrier NAT). */
    network_signals: string[];
    /** The most all network signals together can add. */
    network_cap: number;
    weights: Record<string, number> & { default: number };
    /** Play checks (docs/puzzle-spec.md fair-play table). */
    play: {
      robotic_rounds: number;
      robotic_min_moves: number;
      /** Flag when answer times vary less than this share of their average (basis points). */
      robotic_max_variation_bp: number;
      impossible_min_history: number;
      /** Flag a score at least this many hundredths of the previous best (200 = twice)... */
      impossible_vs_best_x100: number;
      /** ...that is also at or above this percentile of recent rounds (9990 = top 0.1%)... */
      impossible_percentile_bp: number;
      /** ...once there are at least this many recent rounds to compare with. */
      impossible_min_population: number;
    };
    /** Account checks (M6 step 3). */
    accounts: {
      device_farm_accounts: number;
      payout_claimed_by_others: number;
      ad_burst_rewards: number;
      ad_burst_minutes: number;
      ad_min_gap_seconds: number;
      referral_ring_friends: number;
      signup_burst_accounts: number;
      signup_burst_minutes: number;
      shared_network_accounts: number;
      shared_network_hours: number;
      /** Network records (keyed hashes only) are deleted after this many days. */
      network_retention_days: number;
    };
  };
  /** Shown in the app's Help screen. */
  support: { email: string; whatsapp: string | null };
  rate_limits: {
    round_starts_per_minute: number;
    round_submits_per_minute: number;
    daily_starts_per_minute: number;
    withdrawals_per_hour: number;
    payout_checks_per_hour: number;
    referral_claims_per_hour: number;
    /** Per network address, on top of the per-login lock. */
    staff_logins_per_15_minutes: number;
  };
  ad_free_pass_price: NullableNumber;
  payout_guardrail_pct: number;
  calm_mode_interstitial_cap: NullableNumber;
  interstitial_cap: NullableNumber;
  banner_cap: NullableNumber;
  preload_ads_on_wifi_only: boolean;
  offline_seed_limit: number;
  offline_seed_ttl_days: number;
  offline_clock_tolerance_ms: number;
  min_generator_version: number;
  daily: { time_slack_ms: number; grace_ms: number; days_ahead: number };
  challenges_per_day: number;
  challenge_pool: { key: string; target: number }[];
  leaderboards: { weekly_method: WeeklyRankMethod };
  share_url: string;
  display_names: {
    min_length: number;
    max_length: number;
    max_digit_run: number;
    blocked_words: string[];
  };
  puzzle_types: { what_comes_next: boolean; number_balance: boolean; rotate_fit: boolean };
  rewards: {
    xp_per_round: NullableNumber;
    xp_per_correct: NullableNumber;
    xp_round_cap: NullableNumber;
    xp_min_correct: NullableNumber;
    daily_xp_base: NullableNumber;
    daily_xp_per_correct: NullableNumber;
    streak_xp_max_days: NullableNumber;
    streak_rp_min_days: NullableNumber;
    rp_per_round: NullableNumber;
    streak_xp: NullableNumber;
    streak_rp: NullableNumber;
    challenge_xp: NullableNumber;
    challenge_rp: NullableNumber;
    referral_bonus_rp: NullableNumber;
    level_curve: number[] | null;
  };
  flags: {
    offerwall: boolean;
    referrals: boolean;
    ad_free_pass: boolean;
    sponsored_videos: boolean;
    live_arena: boolean;
    squads: boolean;
    kids_mode: boolean;
    /** Bank logos in the bank picker; off until the lawyer approves (M5). */
    bank_logos: boolean;
  };
}

const count = { type: 'integer', minimum: 0 } as const;
const nullableCount = { type: ['integer', 'null'], minimum: 0 } as const;
const percent = { type: 'integer', minimum: 0, maximum: 100 } as const;
const nullablePercent = { type: ['integer', 'null'], minimum: 0, maximum: 100 } as const;
const flag = { type: 'boolean' } as const;
const name = { type: 'string', minLength: 1 } as const;

function strictObject(properties: Record<string, object>) {
  return {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  } as const;
}

export const countryConfigSchema = strictObject({
  currency: { type: 'string', pattern: '^[A-Z]{3}$' },
  timezone: name,
  min_age: { type: ['integer', 'null'], minimum: 1, maximum: 18 },
  phone_reverify_inactive_days: { type: 'integer', minimum: 1 },
  rp_to_minor_unit_rate: {
    type: ['object', 'null'],
    additionalProperties: false,
    required: ['rp', 'minor_units'],
    properties: {
      rp: { type: 'integer', minimum: 1 },
      minor_units: { type: 'integer', minimum: 1 },
    },
  },
  min_payout: strictObject({ bank: nullableCount, airtime: nullableCount }),
  daily_rp_cap: count,
  daily_rewarded_views: count,
  boost_types: { type: 'array', items: name },
  boost_plus_seconds: count,
  boost_rules: strictObject({
    inventory_max: count,
    open_tokens_max: { type: 'integer', minimum: 1 },
    token_ttl_minutes: { type: 'integer', minimum: 1 },
    streak_save_every_days: { type: 'integer', minimum: 1 },
    ssv_max_age_minutes: { type: 'integer', minimum: 1 },
  }),
  lives_per_round: { type: 'integer', minimum: 1, maximum: 9 },
  continue_lives: { type: 'integer', minimum: 1, maximum: 9 },
  max_continues_per_round: { type: 'integer', minimum: 0, maximum: 3 },
  continue_max_pause_ms: { type: 'integer', minimum: 1000 },
  interstitial_every_n_rounds: { type: 'integer', minimum: 1 },
  interstitial_first_rounds_free: count,
  referral_reward_kobo: count,
  referral_welcome_kobo: count,
  referral_monthly_cap: count,
  referral_play_days: { type: 'integer', minimum: 1 },
  payout_fees_kobo: strictObject({ bank: count, airtime: count }),
  adjustment_second_approver_rp: { type: 'integer', minimum: 1 },
  invite_min_account_days: count,
  invite_every_days: { type: 'integer', minimum: 1 },
  review_window_hours: count,
  first_withdrawal_hold_hours: count,
  offerwall_share: nullablePercent,
  payout_providers: strictObject({ bank: name, airtime: name }),
  identity_check_min_kobo: nullableCount,
  risk_thresholds: { type: 'object', additionalProperties: { type: 'number' } },
  fair_play: strictObject({ min_reaction_ms: count, round_tolerance_ms: count }),
  risk: strictObject({
    hold_score: { type: 'integer', minimum: 1, maximum: 100 },
    pause_score: { type: 'integer', minimum: 1, maximum: 100 },
    network_signals: { type: 'array', items: name },
    network_cap: percent,
    weights: { type: 'object', required: ['default'], additionalProperties: percent, properties: { default: percent } },
    play: strictObject({
      robotic_rounds: { type: 'integer', minimum: 1, maximum: 50 },
      robotic_min_moves: { type: 'integer', minimum: 10 },
      robotic_max_variation_bp: { type: 'integer', minimum: 0, maximum: 10000 },
      impossible_min_history: count,
      impossible_vs_best_x100: { type: 'integer', minimum: 100 },
      impossible_percentile_bp: { type: 'integer', minimum: 5000, maximum: 10000 },
      impossible_min_population: count,
    }),
    accounts: strictObject({
      device_farm_accounts: { type: 'integer', minimum: 2 },
      payout_claimed_by_others: { type: 'integer', minimum: 1 },
      ad_burst_rewards: { type: 'integer', minimum: 2 },
      ad_burst_minutes: { type: 'integer', minimum: 1 },
      ad_min_gap_seconds: count,
      referral_ring_friends: { type: 'integer', minimum: 2 },
      signup_burst_accounts: { type: 'integer', minimum: 2 },
      signup_burst_minutes: { type: 'integer', minimum: 1 },
      shared_network_accounts: { type: 'integer', minimum: 2 },
      shared_network_hours: { type: 'integer', minimum: 1 },
      network_retention_days: { type: 'integer', minimum: 1, maximum: 365 },
    }),
  }),
  support: strictObject({
    email: { type: 'string', pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$', maxLength: 200 },
    whatsapp: { type: ['string', 'null'], pattern: '^\\+[0-9]{8,15}$' },
  }),
  rate_limits: strictObject({
    round_starts_per_minute: { type: 'integer', minimum: 1 },
    round_submits_per_minute: { type: 'integer', minimum: 1 },
    daily_starts_per_minute: { type: 'integer', minimum: 1 },
    withdrawals_per_hour: { type: 'integer', minimum: 1 },
    payout_checks_per_hour: { type: 'integer', minimum: 1 },
    referral_claims_per_hour: { type: 'integer', minimum: 1 },
    staff_logins_per_15_minutes: { type: 'integer', minimum: 1 },
  }),
  ad_free_pass_price: nullableCount,
  payout_guardrail_pct: percent,
  calm_mode_interstitial_cap: nullableCount,
  interstitial_cap: nullableCount,
  banner_cap: nullableCount,
  preload_ads_on_wifi_only: flag,
  offline_seed_limit: count,
  offline_seed_ttl_days: { type: 'integer', minimum: 1 },
  offline_clock_tolerance_ms: count,
  min_generator_version: { type: 'integer', minimum: 1 },
  daily: strictObject({
    time_slack_ms: count,
    grace_ms: count,
    days_ahead: { type: 'integer', minimum: 1, maximum: 60 },
  }),
  challenges_per_day: count,
  challenge_pool: {
    type: 'array',
    items: strictObject({
      key: {
        type: 'string',
        enum: ['play_rounds', 'correct_answers', 'reach_combo', 'star_round', 'finish_daily'],
      },
      target: { type: 'integer', minimum: 1 },
    }),
  },
  leaderboards: strictObject({
    weekly_method: { type: 'string', enum: ['best_round', 'weekly_total'] },
  }),
  share_url: { type: 'string', pattern: '^https://' },
  display_names: strictObject({
    min_length: { type: 'integer', minimum: 1 },
    max_length: { type: 'integer', minimum: 1 },
    max_digit_run: count,
    blocked_words: { type: 'array', items: name },
  }),
  puzzle_types: strictObject({ what_comes_next: flag, number_balance: flag, rotate_fit: flag }),
  rewards: strictObject({
    xp_per_round: nullableCount,
    xp_per_correct: nullableCount,
    xp_round_cap: nullableCount,
    xp_min_correct: nullableCount,
    daily_xp_base: nullableCount,
    daily_xp_per_correct: nullableCount,
    streak_xp_max_days: nullableCount,
    streak_rp_min_days: nullableCount,
    rp_per_round: nullableCount,
    streak_xp: nullableCount,
    streak_rp: nullableCount,
    challenge_xp: nullableCount,
    challenge_rp: nullableCount,
    referral_bonus_rp: nullableCount,
    level_curve: { type: ['array', 'null'], items: count },
  }),
  flags: strictObject({
    offerwall: flag,
    referrals: flag,
    ad_free_pass: flag,
    sponsored_videos: flag,
    live_arena: flag,
    squads: flag,
    kids_mode: flag,
    bank_logos: flag,
  }),
});

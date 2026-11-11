import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import type { CreditPolicy } from '../ledger/ledger.service.js';
import type { CountryConfig } from './config.schema.js';

export interface VersionedConfig {
  country: string;
  version: number;
  config: CountryConfig;
}

export class InvalidConfigError extends Error {}

export async function getLiveConfig(
  db: pg.Pool | pg.PoolClient,
  country: string,
): Promise<VersionedConfig | null> {
  const result = await db.query<{ version: number; config: CountryConfig }>(
    `SELECT version, config FROM country_config
     WHERE country = $1 ORDER BY version DESC LIMIT 1`,
    [country],
  );
  const row = result.rows[0];
  return row ? { country, version: row.version, config: row.config } : null;
}

/** The live config for the user's country. */
export async function configForUser(
  db: pg.Pool | pg.PoolClient,
  userId: string,
): Promise<CountryConfig> {
  const user = await db.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [
    userId,
  ]);
  const country = user.rows[0]?.country;
  const live = country ? await getLiveConfig(db, country) : null;
  if (!live) {
    throw new Error(`No config for user ${userId}`);
  }
  return live.config;
}

function assertValidTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new InvalidConfigError(`Unknown timezone: ${timezone}`);
  }
}

/**
 * Pause can't come before hold, and network signals (shared by many people on
 * carrier NAT) must never reach the hold score on their own (owner, M6).
 */
function assertValidRisk(risk: CountryConfig['risk']): void {
  if (risk.pause_score < risk.hold_score) throw new InvalidConfigError('risk.pause_score must be at least risk.hold_score');
  if (risk.network_cap >= risk.hold_score) throw new InvalidConfigError('risk.network_cap must be below risk.hold_score');
}

export async function publishConfig(
  pool: pg.Pool,
  input: { country: string; config: CountryConfig; actor: string },
): Promise<VersionedConfig> {
  assertValidTimezone(input.config.timezone);
  assertValidRisk(input.config.risk);
  return withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `country_config:${input.country}`,
    ]);
    const previous = await getLiveConfig(client, input.country);
    const version = (previous?.version ?? 0) + 1;
    await client.query(
      `INSERT INTO country_config (country, version, config, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [input.country, version, input.config, input.actor],
    );
    await client.query(
      `INSERT INTO audit_log (actor, action, entity, entity_id, before, after)
       VALUES ($1, 'config.publish', 'country_config', $2, $3, $4)`,
      [input.actor, `${input.country}:${version}`, previous?.config ?? null, input.config],
    );
    return { country: input.country, version, config: input.config };
  });
}

/** Only what the app needs. Thresholds and revenue shares stay on the server. */
export function toPublicConfig(config: CountryConfig) {
  return {
    currency: config.currency,
    timezone: config.timezone,
    min_age: config.min_age,
    rp_to_minor_unit_rate: config.rp_to_minor_unit_rate,
    min_payout: config.min_payout,
    daily_rp_cap: config.daily_rp_cap,
    daily_rewarded_views: config.daily_rewarded_views,
    boost_types: config.boost_types,
    boost_plus_seconds: config.boost_plus_seconds,
    lives_per_round: config.lives_per_round,
    continue_lives: config.continue_lives,
    max_continues_per_round: config.max_continues_per_round,
    interstitial_every_n_rounds: config.interstitial_every_n_rounds,
    interstitial_first_rounds_free: config.interstitial_first_rounds_free,
    referral_reward_kobo: config.referral_reward_kobo,
    referral_welcome_kobo: config.referral_welcome_kobo,
    payout_fees_kobo: config.payout_fees_kobo,
    invite_min_account_days: config.invite_min_account_days,
    invite_every_days: config.invite_every_days,
    review_window_hours: config.review_window_hours,
    first_withdrawal_hold_hours: config.first_withdrawal_hold_hours,
    calm_mode_interstitial_cap: config.calm_mode_interstitial_cap,
    interstitial_cap: config.interstitial_cap,
    banner_cap: config.banner_cap,
    preload_ads_on_wifi_only: config.preload_ads_on_wifi_only,
    offline_seed_limit: config.offline_seed_limit,
    min_generator_version: config.min_generator_version,
    puzzle_types: config.puzzle_types,
    share_url: config.share_url,
    xp: {
      per_round: config.rewards.xp_per_round,
      per_correct: config.rewards.xp_per_correct,
      round_cap: config.rewards.xp_round_cap,
      min_correct: config.rewards.xp_min_correct,
    },
    flags: config.flags,
    support: config.support,
    // For the Privacy screen: how long network records are kept (the rest of risk stays private).
    network_retention_days: config.risk.accounts.network_retention_days,
  };
}

export function toCreditPolicy(config: CountryConfig): CreditPolicy {
  return {
    dailyRpCap: config.daily_rp_cap,
    reviewWindowHours: config.review_window_hours,
    timezone: config.timezone,
  };
}

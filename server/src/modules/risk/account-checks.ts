import type pg from 'pg';
import type { CountryConfig } from '../config/config.schema.js';
import { configForUser } from '../config/config.service.js';
import { raiseFlagOnce } from './risk.service.js';

// Fair-play checks on accounts (M6 step 3): device farms, one payout account
// claimed by many players, ad-reward bursts and referral rings. They raise
// flags for a person to review; none of them blocks play by itself.

type Db = pg.Pool | pg.PoolClient;
export type AccountChecks = CountryConfig['risk']['accounts'];

/**
 * Device farm: many accounts on one device. Every account on it is flagged,
 * so a reviewer sees them together.
 */
export async function checkDeviceFarm(db: Db, deviceHash: string, checks: AccountChecks): Promise<string[]> {
  const users = await db.query<{ user_id: string }>(
    `SELECT DISTINCT d.user_id FROM devices d JOIN users u ON u.id = d.user_id
     WHERE d.device_hash = $1 AND u.status <> 'deleted'`,
    [deviceHash],
  );
  const ids = users.rows.map((row) => row.user_id);
  if (ids.length < checks.device_farm_accounts) return [];
  for (const userId of ids) {
    await raiseFlagOnce(db, {
      userId,
      signal: 'device_farm',
      reasons: [`${ids.length} accounts sign in on the same device.`],
      details: { device: deviceHash.slice(0, 10), accounts: ids.length },
    });
  }
  return ids;
}

/**
 * One payout account wanted by many players: the player who added it first
 * is flagged too, once several others have tried to add the same account.
 */
export async function checkPayoutClaimedByMany(db: Db, holderId: string, detailsHash: string, checks: AccountChecks): Promise<boolean> {
  const tries = await db.query<{ n: number }>(
    `SELECT count(DISTINCT user_id)::int AS n FROM risk_flags
     WHERE signal = 'shared_payout_destination' AND details ->> 'destination' = $1 AND user_id <> $2`,
    [detailsHash.slice(0, 16), holderId],
  );
  const others = tries.rows[0]!.n;
  if (others < checks.payout_claimed_by_others) return false;
  await raiseFlagOnce(db, {
    userId: holderId,
    signal: 'shared_payout_destination',
    reasons: [`${others} other players tried to add this player's payout account.`],
    details: { destination: detailsHash.slice(0, 16), others },
  });
  return true;
}

/**
 * Ad-reward bursts: more rewarded videos in a short time than a person can
 * watch, or two rewards closer together than a video lasts.
 */
export async function checkAdBurst(db: Db, userId: string, nowMs: number): Promise<boolean> {
  const checks = (await configForUser(db, userId)).risk.accounts;
  const recent = await db.query<{ n: number; closest_ms: number | null }>(
    `WITH v AS (
       SELECT verified_at FROM ad_views
       WHERE user_id = $1 AND status = 'verified' AND verified_at > to_timestamp($2 / 1000.0) - make_interval(mins => $3)
     ), gaps AS (
       SELECT EXTRACT(EPOCH FROM verified_at - lag(verified_at) OVER (ORDER BY verified_at)) * 1000 AS gap FROM v
     )
     SELECT (SELECT count(*)::int FROM v) AS n, (SELECT MIN(gap)::float8 FROM gaps) AS closest_ms`,
    [userId, nowMs, checks.ad_burst_minutes],
  );
  const { n, closest_ms: closest } = recent.rows[0]!;
  const tooMany = n >= checks.ad_burst_rewards;
  const tooFast = closest !== null && closest < checks.ad_min_gap_seconds * 1000;
  if (!tooMany && !tooFast) return false;
  const reasons = [
    ...(tooMany ? [`${n} rewarded videos in ${checks.ad_burst_minutes} minutes.`] : []),
    ...(tooFast ? [`Two rewards ${Math.round((closest ?? 0) / 1000)} seconds apart, faster than a video plays.`] : []),
  ];
  await raiseFlagOnce(db, { userId, signal: 'ad_reward_burst', reasons, details: { rewards: n, closest_ms: closest } });
  return true;
}

/**
 * Referral ring: several friends invited by the same player who share
 * devices or payout accounts with each other. Network addresses are not used
 * here (carrier NAT makes them shared by strangers).
 */
export async function checkReferralRing(db: Db, referrerId: string, checks: AccountChecks): Promise<string[]> {
  const linked = await db.query<{ user_id: string }>(
    `WITH friends AS (SELECT referred_id AS id FROM referrals WHERE referrer_id = $1),
     shared_device AS (
       SELECT d.user_id FROM devices d JOIN friends f ON f.id = d.user_id
       WHERE EXISTS (SELECT 1 FROM devices o JOIN friends g ON g.id = o.user_id WHERE o.device_hash = d.device_hash AND o.user_id <> d.user_id)
     ),
     shared_payout AS (
       SELECT p.user_id FROM payout_destinations p JOIN friends f ON f.id = p.user_id
       WHERE EXISTS (SELECT 1 FROM risk_flags r JOIN friends g ON g.id = r.user_id
                     WHERE r.signal = 'shared_payout_destination' AND r.details ->> 'destination' = left(p.details_hash, 16) AND r.user_id <> p.user_id)
     )
     SELECT user_id FROM shared_device UNION SELECT user_id FROM shared_payout`,
    [referrerId],
  );
  const ids = linked.rows.map((row) => row.user_id);
  if (ids.length < checks.referral_ring_friends) return [];
  const reasons = [`${ids.length} friends invited by the same player share devices or payout accounts with each other.`];
  await raiseFlagOnce(db, { userId: referrerId, signal: 'referral_ring', reasons, details: { friends: ids.length } });
  for (const userId of ids) {
    await raiseFlagOnce(db, { userId, signal: 'referral_ring', reasons, details: { friends: ids.length, inviter: referrerId } });
  }
  return ids;
}

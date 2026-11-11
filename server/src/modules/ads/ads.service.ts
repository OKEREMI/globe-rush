import { checkAdBurst } from '../risk/account-checks.js';
import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';
import { configForUser } from '../config/config.service.js';
import { streakSaveProblem } from './streak-save.js';
import { AdmobKeyStore, KeysUnavailableError, parseSsvQuery, verifySignature } from './ssv.js';

// CLAUDE.md Rule 1: this module grants boosts and continues only. It must never
// import or write the points ledger; ads.guard.test.ts checks that.

type Db = pg.Pool | pg.PoolClient;

/** Rewards a player can ask a video for from the boost sheet. */
export const INVENTORY_REWARDS = ['plus_seconds', 'hint', 'streak_save'] as const;
export type InventoryReward = (typeof INVENTORY_REWARDS)[number];
export type AdReward = InventoryReward | 'continue';

export interface AdViewRow {
  id: string;
  user_id: string;
  token: string;
  reward_id: AdReward;
  seed: string | null;
  status: 'issued' | 'verified' | 'rejected' | 'expired';
  expires_at: Date;
}

/** The country's local date (caps reset at local midnight, decision G9). */
export async function localDay(db: Db, timezone: string, nowMs: number): Promise<string> {
  const result = await db.query<{ day: string }>(
    `SELECT (to_timestamp($1 / 1000.0) AT TIME ZONE $2)::date::text AS day`,
    [nowMs, timezone],
  );
  return result.rows[0]!.day;
}

export async function lockUserAds(db: pg.PoolClient, userId: string): Promise<void> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [`ads:${userId}`]);
}

/** Verified videos today plus offers still open; both count toward the daily cap. */
async function videosUsedToday(db: Db, userId: string, day: string, nowMs: number): Promise<number> {
  const result = await db.query<{ used: number }>(
    `SELECT count(*)::int AS used FROM ad_views
     WHERE user_id = $1 AND local_day = $2 AND network = 'admob'
       AND (status = 'verified' OR (status = 'issued' AND expires_at > to_timestamp($3 / 1000.0)))`,
    [userId, day, nowMs],
  );
  return result.rows[0]!.used;
}

/** Open boost-sheet offers. Continue offers belong to a round and don't count. */
async function openOffers(db: Db, userId: string, nowMs: number, reward?: AdReward): Promise<number> {
  const result = await db.query<{ open: number }>(
    `SELECT count(*)::int AS open FROM ad_views
     WHERE user_id = $1 AND status = 'issued' AND expires_at > to_timestamp($2 / 1000.0)
       AND reward_id <> 'continue' AND ($3::text IS NULL OR reward_id = $3)`,
    [userId, nowMs, reward ?? null],
  );
  return result.rows[0]!.open;
}

export async function unusedBoosts(db: Db, userId: string, type: InventoryReward): Promise<number> {
  const result = await db.query<{ unused: number }>(
    `SELECT count(*)::int AS unused FROM boosts
     WHERE user_id = $1 AND type = $2 AND consumed_at IS NULL`,
    [userId, type],
  );
  return result.rows[0]!.unused;
}

async function deviceFor(db: Db, sessionId: string | null): Promise<string | null> {
  if (!sessionId || !/^[0-9a-f-]{36}$/.test(sessionId)) return null;
  const result = await db.query<{ device_id: string }>('SELECT device_id FROM sessions WHERE id = $1', [
    sessionId,
  ]);
  return result.rows[0]?.device_id ?? null;
}

export interface NewAdView {
  userId: string;
  sessionId: string | null;
  reward: AdReward;
  seed?: string;
  config: CountryConfig;
  nowMs: number;
}

/**
 * Checks the daily cap and open-offer limit, then records a single-use token.
 * Call inside a transaction that holds lockUserAds.
 */
export async function createAdView(client: pg.PoolClient, input: NewAdView) {
  const { config, nowMs, userId } = input;
  const day = await localDay(client, config.timezone, nowMs);
  if ((await videosUsedToday(client, userId, day, nowMs)) >= config.daily_rewarded_views) {
    throw new AuthError('daily_limit', 409);
  }
  const limited = input.reward !== 'continue';
  if (limited && (await openOffers(client, userId, nowMs)) >= config.boost_rules.open_tokens_max) {
    throw new AuthError('too_many_open_offers', 409);
  }
  const token = randomBytes(18).toString('base64url');
  const result = await client.query<{ id: string; token: string; expires_at: Date }>(
    `INSERT INTO ad_views (user_id, device_id, token, network, reward_type, reward_id, seed,
                           local_day, created_at, expires_at)
     VALUES ($1, $2, $3, 'admob', 'boost', $4, $5, $6, to_timestamp($7 / 1000.0),
             to_timestamp($7 / 1000.0) + make_interval(mins => $8))
     RETURNING id, token, expires_at`,
    [
      userId,
      await deviceFor(client, input.sessionId),
      token,
      input.reward,
      input.seed ?? null,
      day,
      nowMs,
      config.boost_rules.token_ttl_minutes,
    ],
  );
  const row = result.rows[0]!;
  return { id: row.id, token: row.token, expires_at: row.expires_at.toISOString(), user_id: userId };
}

/** POST /v1/ads/reward-token: a video for a boost from the boost sheet. */
export async function issueRewardToken(
  pool: pg.Pool,
  input: { userId: string; sessionId: string | null; reward: InventoryReward; nowMs: number },
) {
  return withTransaction(pool, async (client) => {
    await lockUserAds(client, input.userId);
    const config = await configForUser(client, input.userId);
    if (!config.boost_types.includes(input.reward)) throw new AuthError('reward_off', 409);
    if (input.reward === 'streak_save') {
      const problem = await streakSaveProblem(client, input.userId, config, input.nowMs);
      if (problem) throw new AuthError(problem, 409);
    }
    // Asking again (after a video that didn't finish) reuses the open offer.
    const open = await client.query<{ token: string; expires_at: Date }>(
      `SELECT token, expires_at FROM ad_views
       WHERE user_id = $1 AND reward_id = $2 AND status = 'issued'
         AND expires_at > to_timestamp($3 / 1000.0)
       ORDER BY created_at DESC LIMIT 1`,
      [input.userId, input.reward, input.nowMs],
    );
    const reuse = open.rows[0];
    if (reuse) {
      return { token: reuse.token, expires_at: reuse.expires_at.toISOString(), user_id: input.userId };
    }
    const held = await unusedBoosts(client, input.userId, input.reward);
    const pending = await openOffers(client, input.userId, input.nowMs, input.reward);
    if (held + pending >= config.boost_rules.inventory_max) {
      throw new AuthError('inventory_full', 409);
    }
    const { token, expires_at, user_id } = await createAdView(client, { ...input, config });
    return { token, expires_at, user_id };
  });
}

/** GET /v1/ads/reward-token/{token}: has the server verified this video yet? */
export async function tokenStatus(pool: pg.Pool, userId: string, token: string, nowMs: number) {
  const result = await pool.query<AdViewRow & { reject_reason: string | null; boost_id: string | null }>(
    `SELECT v.status, v.reward_id, v.reject_reason, v.expires_at, b.id AS boost_id
     FROM ad_views v LEFT JOIN boosts b ON b.source_ad_view_id = v.id
     WHERE v.token = $1 AND v.user_id = $2`,
    [token, userId],
  );
  const row = result.rows[0];
  if (!row) throw new AuthError('unknown_token', 404);
  const expired = row.status === 'issued' && row.expires_at.getTime() <= nowMs;
  return {
    status: expired ? 'expired' : row.status,
    reward: row.reward_id,
    reason: row.reject_reason,
    boost_id: row.boost_id,
  };
}

/** GET /v1/boosts: unused boosts and today's videos left. */
export async function listBoosts(pool: pg.Pool, userId: string, nowMs: number) {
  const config = await configForUser(pool, userId);
  const day = await localDay(pool, config.timezone, nowMs);
  const counts = await pool.query<{ type: InventoryReward; unused: number }>(
    `SELECT type, count(*)::int AS unused FROM boosts
     WHERE user_id = $1 AND consumed_at IS NULL GROUP BY type`,
    [userId],
  );
  const unused = Object.fromEntries(INVENTORY_REWARDS.map((type) => [type, 0])) as Record<
    InventoryReward,
    number
  >;
  for (const row of counts.rows) unused[row.type] = row.unused;
  const used = await videosUsedToday(pool, userId, day, nowMs);
  const offer = (await streakSaveProblem(pool, userId, config, nowMs)) === null;
  const streak = offer
    ? (await pool.query<{ current: number }>('SELECT current FROM streaks WHERE user_id = $1', [userId])).rows[0]
    : undefined;
  return {
    boosts: unused,
    videos_left: Math.max(0, config.daily_rewarded_views - used),
    streak_save_offer: offer,
    /** The streak a save would keep (Home shows 0 once a day is missed). */
    streak_to_save: streak?.current ?? 0,
  };
}

// ---------------------------------------------------------------------------
// AdMob server-side verification callback

export interface SsvDeps {
  keyStore: AdmobKeyStore;
  /** Our AdMob ad unit ids. null = accept any (development only). */
  adUnits: Set<string> | null;
}

export type CallbackOutcome = 'accepted' | 'duplicate' | 'rejected' | 'error' | 'ping';

export interface CallbackResult {
  httpStatus: 200 | 503;
  outcome: CallbackOutcome;
  reason: string | null;
}

class Rejected extends Error {
  constructor(
    readonly outcome: 'rejected' | 'duplicate' | 'ping',
    readonly reason: string,
    readonly adViewId: string | null = null,
  ) {
    super(reason);
  }
}

const UNIQUE_VIOLATION = '23505';

async function markRejected(client: pg.PoolClient, viewId: string, reason: string): Promise<void> {
  await client.query(
    `UPDATE ad_views SET status = 'rejected', reject_reason = $2 WHERE id = $1 AND status = 'issued'`,
    [viewId, reason],
  );
}

async function verifiedToday(client: pg.PoolClient, userId: string, day: string): Promise<number> {
  const result = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ad_views
     WHERE user_id = $1 AND local_day = $2 AND network = 'admob' AND status = 'verified'`,
    [userId, day],
  );
  return result.rows[0]!.n;
}

/** Steps 5 to 7: token, user, freshness, ad unit, caps, then the grant. */
async function grant(
  pool: pg.Pool,
  deps: SsvDeps,
  params: ReturnType<typeof parseSsvQuery>['params'],
  nowMs: number,
): Promise<{ adViewId: string; rejected: string | null }> {
  return withTransaction(pool, async (client) => {
    const found = await client.query<AdViewRow & { local_day: string }>(
      `SELECT id, user_id, token, reward_id, seed, status, expires_at, local_day::text
       FROM ad_views WHERE token = $1 FOR UPDATE`,
      [params.customData],
    );
    const view = found.rows[0];
    if (!view) throw new Rejected('rejected', 'unknown_token');
    if (view.user_id !== params.userId) throw new Rejected('rejected', 'user_mismatch', view.id);
    if (view.status !== 'issued') throw new Rejected('rejected', 'token_used', view.id);

    await lockUserAds(client, view.user_id);
    const config = await configForUser(client, view.user_id);
    const maxAgeMs = config.boost_rules.ssv_max_age_minutes * 60000;
    // Returned, not thrown, so the "rejected" mark is committed.
    const reject = async (reason: string) => {
      await markRejected(client, view.id, reason);
      return { adViewId: view.id, rejected: reason };
    };
    if (params.timestampMs === null || Math.abs(nowMs - params.timestampMs) > maxAgeMs) {
      return reject('stale_timestamp');
    }
    if (deps.adUnits && !deps.adUnits.has(params.adUnit ?? '')) return reject('wrong_ad_unit');
    if (view.expires_at.getTime() <= nowMs) return reject('expired');
    if ((await verifiedToday(client, view.user_id, view.local_day)) >= config.daily_rewarded_views) {
      return reject('daily_limit');
    }
    if (view.reward_id !== 'continue') {
      const held = await unusedBoosts(client, view.user_id, view.reward_id);
      if (held >= config.boost_rules.inventory_max) return reject('inventory_full');
    }
    await client.query(
      `UPDATE ad_views SET status = 'verified', provider_txn_id = $2, ad_unit = $3,
                           verified_at = to_timestamp($4 / 1000.0)
       WHERE id = $1`,
      [view.id, params.transactionId, params.adUnit, nowMs],
    );
    // A continue video is spent by POST /v1/rounds/{seed}/continue, for its own seed.
    if (view.reward_id !== 'continue') {
      await client.query(
        `INSERT INTO boosts (user_id, type, source_ad_view_id, granted_at)
         VALUES ($1, $2, $3, to_timestamp($4 / 1000.0))`,
        [view.user_id, view.reward_id, view.id, nowMs],
      );
    }
    return { adViewId: view.id, rejected: null };
  });
}

async function writeCallbackLog(
  pool: pg.Pool,
  row: { query: string; keyId: string | null; txnId: string | null; adViewId: string | null } & {
    outcome: CallbackOutcome;
    reason: string | null;
  },
): Promise<void> {
  await pool.query(
    `INSERT INTO callback_log (provider, query, key_id, provider_txn_id, ad_view_id, outcome, reason)
     VALUES ('admob', $1, $2, $3, $4, $5, $6)`,
    [row.query.slice(0, 4000), row.keyId, row.txnId, row.adViewId, row.outcome, row.reason],
  );
}

/**
 * Handles one AdMob SSV callback. Every call writes exactly one callback_log
 * row (Rule 3). Decided outcomes answer 200 so AdMob doesn't retry them;
 * 503 only when we can't decide (keys or database unavailable).
 */
export async function handleAdmobCallback(
  pool: pg.Pool,
  deps: SsvDeps,
  rawQuery: string,
  nowMs: number,
): Promise<CallbackResult> {
  const { message, params } = parseSsvQuery(rawQuery);
  let result: CallbackResult;
  let adViewId: string | null = null;
  try {
    if (!message || !params.signature || !params.keyId) {
      throw new Rejected('rejected', 'missing_signature');
    }
    const key = await deps.keyStore.get(params.keyId, nowMs);
    if (!key) throw new Rejected('rejected', 'unknown_key');
    if (!verifySignature(message, params.signature, key)) throw new Rejected('rejected', 'bad_signature');
    // AdMob's "verify URL" check is signed but carries no reward for a player.
    if (!params.customData && !params.userId) throw new Rejected('ping', 'verification_ping');
    if (!params.transactionId) throw new Rejected('rejected', 'missing_transaction');
    const seen = await pool.query('SELECT 1 FROM ad_views WHERE provider_txn_id = $1', [
      params.transactionId,
    ]);
    if (seen.rowCount) throw new Rejected('duplicate', 'replayed_transaction');
    if (!params.customData) throw new Rejected('rejected', 'unknown_token');
    const granted = await grant(pool, deps, params, nowMs);
    adViewId = granted.adViewId;
    // Fair play (M6): a burst of rewards is flagged for review; the reward stands.
    if (!granted.rejected && params.userId) await checkAdBurst(pool, params.userId, nowMs);
    result = granted.rejected
      ? { httpStatus: 200, outcome: 'rejected', reason: granted.rejected }
      : { httpStatus: 200, outcome: 'accepted', reason: null };
  } catch (error) {
    if (error instanceof Rejected) {
      adViewId = error.adViewId;
      result = { httpStatus: 200, outcome: error.outcome, reason: error.reason };
    } else if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
      result = { httpStatus: 200, outcome: 'duplicate', reason: 'replayed_transaction' };
    } else if (error instanceof KeysUnavailableError) {
      result = { httpStatus: 503, outcome: 'error', reason: 'keys_unavailable' };
    } else {
      result = { httpStatus: 503, outcome: 'error', reason: 'server_error' };
    }
  }
  await writeCallbackLog(pool, {
    query: rawQuery,
    keyId: params.keyId,
    txnId: params.transactionId,
    adViewId,
    outcome: result.outcome,
    reason: result.reason,
  });
  return result;
}

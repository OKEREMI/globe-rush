import { checkReferralRing } from '../risk/account-checks.js';
import { raiseFlag } from '../risk/risk.service.js';
import { randomInt } from 'node:crypto';
import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';
import { configForUser, toCreditPolicy } from '../config/config.service.js';
import { creditInTransaction } from '../ledger/ledger.service.js';

// One-level referrals (prompt 15, decision E10), behind the `referrals` flag
// (off until the M6 fraud checks have run, S3). Never tied to anyone paying.

type Db = pg.Pool | pg.PoolClient;

/** No 0/O or 1/I, so a code read aloud or typed from a screenshot works. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 7;
/** Under-18 referrers get XP, never RP (E10). */
const MINOR_REFERRER_XP = 50;
/** A claim must come soon after sign-up. */
const CLAIM_WINDOW_DAYS = 7;

function newCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

export async function codeFor(db: pg.Pool, userId: string): Promise<string> {
  const existing = await db.query<{ code: string }>('SELECT code FROM referral_codes WHERE user_id = $1', [userId]);
  if (existing.rows[0]) return existing.rows[0].code;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await db.query<{ code: string }>(
      `INSERT INTO referral_codes (user_id, code) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET code = referral_codes.code RETURNING code`,
      [userId, newCode()],
    ).catch((error: { code?: string }) => {
      if (error.code === '23505') return null; // the code was taken: try another
      throw error;
    });
    if (result?.rows[0]) return result.rows[0].code;
  }
  throw new Error('could not make a referral code');
}

/** The Play Store link; Google Play hands `referrer` to the app after install. */
export function inviteLink(config: CountryConfig, code: string): string {
  const referrer = encodeURIComponent(`gr_code=${code}`);
  return `${config.share_url}&referrer=${referrer}`;
}

function lagosMonthStart(nowMs: number): string {
  return `${new Date(nowMs + 3600_000).toISOString().slice(0, 7)}-01`;
}

/** GET /v1/referrals: code, link, reward and progress (invited, joined, verified, paid). */
export async function referralSummary(pool: pg.Pool, input: { userId: string; nowMs: number }) {
  const config = await configForUser(pool, input.userId);
  const enabled = config.flags.referrals;
  const code = enabled ? await codeFor(pool, input.userId) : null;
  const rows = await pool.query<{ status: string; play_days: number; created_at: Date }>(
    `SELECT status, play_days, created_at FROM referrals WHERE referrer_id = $1 ORDER BY created_at DESC`,
    [input.userId],
  );
  const thisMonth = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM referrals WHERE referrer_id = $1 AND status IN ('qualified', 'paid')
       AND qualified_at >= ($2::date - interval '1 hour')`,
    [input.userId, lagosMonthStart(input.nowMs)],
  );
  return {
    enabled,
    code,
    link: code ? inviteLink(config, code) : null,
    reward_kobo: config.referral_reward_kobo,
    welcome_kobo: config.referral_welcome_kobo,
    play_days_needed: config.referral_play_days,
    monthly_cap: config.referral_monthly_cap,
    this_month: thisMonth.rows[0]!.n,
    friends: rows.rows.map((row) => ({
      status: row.status === 'joined' ? (row.play_days > 0 ? 'playing' : 'joined') : row.status,
      play_days: row.play_days,
      joined_at: row.created_at,
    })),
  };
}

async function sharesDevice(db: Db, a: string, b: string): Promise<boolean> {
  const result = await db.query(
    `SELECT 1 FROM devices x JOIN devices y ON y.device_hash = x.device_hash WHERE x.user_id = $1 AND y.user_id = $2 LIMIT 1`,
    [a, b],
  );
  return Boolean(result.rowCount);
}

async function sharesPayoutAccount(db: Db, a: string, b: string): Promise<boolean> {
  const result = await db.query(
    `SELECT 1 FROM payout_destinations x JOIN payout_destinations y ON y.details_hash = x.details_hash
     WHERE x.user_id = $1 AND y.user_id = $2 LIMIT 1`,
    [a, b],
  );
  return Boolean(result.rowCount);
}

/** What a reviewer reads for each referral signal (never shown to players). */
const REFERRAL_REASONS: Record<string, string> = {
  self_referral: 'Tried to use their own invite code.',
  same_device_referral: 'Inviter and invited friend sign in on the same device.',
  shared_payout_referral: 'Inviter and invited friend use the same payout account.',
};

async function flag(db: Db, userIds: string[], signal: string, details: object): Promise<void> {
  for (const userId of userIds) {
    await raiseFlag(db, { userId, signal, reasons: [REFERRAL_REASONS[signal] ?? signal], details });
  }
}

/** POST /v1/referrals/claim: a new player names who invited them (link or code). */
export async function claimReferral(
  pool: pg.Pool,
  input: { userId: string; code: string; source: 'link' | 'code'; nowMs: number },
) {
  const config = await configForUser(pool, input.userId);
  if (!config.flags.referrals) throw new AuthError('referrals_off', 409);
  const code = input.code.trim().toUpperCase();
  const own = await pool.query('SELECT 1 FROM referral_codes WHERE code = $1 AND user_id = $2', [code, input.userId]);
  if (own.rowCount) {
    // Flagged outside the claim's transaction, so the flag stays when the claim is refused.
    await flag(pool, [input.userId], 'self_referral', { code });
    throw new AuthError('self_referral', 409);
  }
  return withTransaction(pool, async (client) => {
    const me = await client.query<{ created_at: Date }>('SELECT created_at FROM users WHERE id = $1', [input.userId]);
    if (input.nowMs - me.rows[0]!.created_at.getTime() > CLAIM_WINDOW_DAYS * 86400_000) {
      throw new AuthError('claim_window_passed', 409);
    }
    const owner = await client.query<{ user_id: string }>(
      `SELECT c.user_id FROM referral_codes c JOIN users u ON u.id = c.user_id WHERE c.code = $1 AND u.status = 'active'`,
      [code],
    );
    const referrerId = owner.rows[0]?.user_id;
    if (!referrerId) throw new AuthError('unknown_code', 404);
    const existing = await client.query('SELECT 1 FROM referrals WHERE referred_id = $1', [input.userId]);
    if (existing.rowCount) throw new AuthError('already_referred', 409);
    const sameDevice = await sharesDevice(client, referrerId, input.userId);
    await client.query(
      `INSERT INTO referrals (referrer_id, referred_id, source, status, block_reason) VALUES ($1, $2, $3, $4, $5)`,
      [referrerId, input.userId, input.source, sameDevice ? 'blocked' : 'joined', sameDevice ? 'same_device' : null],
    );
    if (sameDevice) await flag(client, [referrerId, input.userId], 'same_device_referral', {});
    await checkReferralRing(client, referrerId, config.risk.accounts);
    return { status: sameDevice ? 'blocked' : 'joined' };
  });
}

/** RP for a naira amount at the country's rate, or null while the rate is TBD. */
function rpFor(config: CountryConfig, kobo: number): number | null {
  const rate = config.rp_to_minor_unit_rate;
  if (!rate) return null;
  return Math.floor((kobo * rate.rp) / rate.minor_units);
}

interface ReferralRow {
  id: string;
  referrer_id: string;
  referred_id: string;
  status: string;
}

async function payReferral(client: pg.PoolClient, row: ReferralRow, nowMs: number): Promise<boolean> {
  const config = await configForUser(client, row.referred_id);
  const reward = rpFor(config, config.referral_reward_kobo);
  const welcome = rpFor(config, config.referral_welcome_kobo);
  if (reward === null || welcome === null) return false; // waits for TBD_RP_RATE_NG
  const referrer = await client.query<{ adult: boolean }>(
    `SELECT COALESCE(adult_from <= $2::date, false) AS adult FROM users WHERE id = $1`,
    [row.referrer_id, new Date(nowMs).toISOString().slice(0, 10)],
  );
  const policy = toCreditPolicy(config);
  if (referrer.rows[0]!.adult && reward > 0) {
    await creditInTransaction(client, {
      userId: row.referrer_id, currency: 'RP', amount: reward, reason: 'referral', refType: 'referral',
      refId: `referrer:${row.id}`, policy,
    });
  } else if (!referrer.rows[0]!.adult) {
    await creditInTransaction(client, {
      userId: row.referrer_id, currency: 'XP', amount: MINOR_REFERRER_XP, reason: 'referral', refType: 'referral',
      refId: `referrer:${row.id}`, policy,
    });
  }
  if (welcome > 0) {
    await creditInTransaction(client, {
      userId: row.referred_id, currency: 'RP', amount: welcome, reason: 'referral', refType: 'referral',
      refId: `welcome:${row.id}`, policy,
    });
  }
  await client.query(`UPDATE referrals SET status = 'paid', paid_at = to_timestamp($2 / 1000.0) WHERE id = $1`, [
    row.id,
    nowMs,
  ]);
  return true;
}

/**
 * Called after every verified round and finished Daily Puzzle. Counts the
 * friend's distinct UTC play days; at the target, checks the rules and pays.
 */
export async function advanceReferral(client: pg.PoolClient, referredId: string, nowMs: number): Promise<void> {
  const found = await client.query<ReferralRow>(
    `SELECT id, referrer_id, referred_id, status FROM referrals WHERE referred_id = $1 AND status = 'joined' FOR UPDATE`,
    [referredId],
  );
  const row = found.rows[0];
  if (!row) return;
  const days = await client.query<{ n: number }>(
    `SELECT count(DISTINCT day)::int AS n FROM (
       SELECT (server_received_at AT TIME ZONE 'UTC')::date AS day FROM rounds WHERE user_id = $1 AND status = 'verified'
       UNION SELECT date FROM daily_attempts WHERE user_id = $1 AND status = 'finished') played`,
    [referredId],
  );
  const playDays = days.rows[0]!.n;
  await client.query('UPDATE referrals SET play_days = $2 WHERE id = $1', [row.id, playDays]);
  const config = await configForUser(client, referredId);
  if (playDays < config.referral_play_days) return;

  const friend = await client.query<{ adult: boolean; verified: boolean }>(
    `SELECT COALESCE(adult_from <= $2::date, false) AS adult, phone_hash IS NOT NULL AS verified FROM users WHERE id = $1`,
    [referredId, new Date(nowMs).toISOString().slice(0, 10)],
  );
  const block = async (reason: string) => {
    await client.query(`UPDATE referrals SET status = 'blocked', block_reason = $2 WHERE id = $1`, [row.id, reason]);
  };
  if (!friend.rows[0]!.verified) return block('phone_not_verified');
  if (!friend.rows[0]!.adult) return block('friend_under_18');
  if (await sharesDevice(client, row.referrer_id, referredId)) {
    await flag(client, [row.referrer_id, referredId], 'same_device_referral', {});
    return block('same_device');
  }
  if (await sharesPayoutAccount(client, row.referrer_id, referredId)) {
    await flag(client, [row.referrer_id, referredId], 'shared_payout_referral', {});
    return block('shared_payout_account');
  }
  const ring = await checkReferralRing(client, row.referrer_id, config.risk.accounts);
  if (ring.includes(referredId)) return block('referral_ring');
  const month = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM referrals WHERE referrer_id = $1 AND status IN ('qualified', 'paid')
       AND qualified_at >= ($2::date - interval '1 hour')`,
    [row.referrer_id, lagosMonthStart(nowMs)],
  );
  if (month.rows[0]!.n >= config.referral_monthly_cap) return block('monthly_cap');
  await client.query(`UPDATE referrals SET status = 'qualified', qualified_at = to_timestamp($2 / 1000.0) WHERE id = $1`, [
    row.id,
    nowMs,
  ]);
  await payReferral(client, { ...row, status: 'qualified' }, nowMs);
}

/** Job: pays qualified referrals that were waiting for the RP rate. */
export async function payWaitingReferrals(pool: pg.Pool, nowMs: number): Promise<number> {
  const waiting = await pool.query<ReferralRow>(`SELECT id, referrer_id, referred_id, status FROM referrals WHERE status = 'qualified'`);
  let paid = 0;
  for (const row of waiting.rows) {
    if (await withTransaction(pool, (client) => payReferral(client, row, nowMs))) paid += 1;
  }
  return paid;
}

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { withTransaction } from '../../db/postgres.js';
import { ADULT, NOT_YET_ADULT, appPool, insertUser } from '../../test/db.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { advanceReferral, payWaitingReferrals } from './referrals.service.js';

const secret = randomBytes(32);
const up = async () => {};
const ON = 'RF';
const TBD = 'RT';
const OFF = 'RO';
const CAP1 = 'RC';
const NOW = Date.now();

let pool: pg.Pool;
let app: FastifyInstance;

beforeAll(async () => {
  pool = appPool();
  app = buildApp({ checks: { postgres: up, redis: up }, referrals: { pool, jwtSecret: secret } });
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  const on = { ...nigeria, flags: { ...nigeria.flags, referrals: true } };
  // Test values only (decision S13): 1 RP = ₦1.
  const rate = { rp_to_minor_unit_rate: { rp: 1, minor_units: 100 } };
  await publishConfig(pool, { country: ON, config: { ...on, ...rate }, actor: 'test' });
  await publishConfig(pool, { country: TBD, config: on, actor: 'test' });
  await publishConfig(pool, { country: OFF, config: { ...nigeria, ...rate }, actor: 'test' });
  await publishConfig(pool, { country: CAP1, config: { ...on, ...rate, referral_monthly_cap: 1 }, actor: 'test' });
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

async function player(country = ON, options: { adultFrom?: string; verified?: boolean; device?: string } = {}) {
  const userId = await insertUser(pool, options.adultFrom ?? ADULT);
  await pool.query('UPDATE users SET country = $2, phone_hash = $3 WHERE id = $1', [
    userId,
    country,
    options.verified === false ? null : randomUUID(),
  ]);
  await pool.query('INSERT INTO devices (user_id, device_hash) VALUES ($1, $2)', [userId, options.device ?? randomUUID()]);
  return userId;
}

const auth = async (userId: string) => ({
  authorization: `Bearer ${await new SignJWT({ sid: randomUUID() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setExpirationTime('5m')
    .sign(secret)}`,
});

async function summary(userId: string) {
  return (await app.inject({ method: 'GET', url: '/v1/referrals', headers: await auth(userId) })).json();
}

async function claim(userId: string, code: string) {
  return app.inject({ method: 'POST', url: '/v1/referrals/claim', headers: await auth(userId), payload: { code, source: 'link' } });
}

/** Verified rounds on [days] different UTC days, then the qualification check. */
async function playOnDays(userId: string, days: number) {
  for (let day = 0; day < days; day += 1) {
    const seed = randomBytes(8).toString('hex');
    await pool.query(
      `INSERT INTO round_seeds (seed, user_id, puzzle_type, start_level, generator, rules_version, offline, expires_at)
       VALUES ($1, $2, 'what_comes_next', 2, 1, 1, false, now() + interval '1 day')`,
      [seed, userId],
    );
    await pool.query(
      `INSERT INTO rounds (user_id, seed, puzzle_type, generator, rules_version, start_level, moves, payload_hash,
                           played_offline, server_received_at, status, server_score)
       VALUES ($1, $2, 'what_comes_next', 1, 1, 2, '[]', 'h', false, now() - make_interval(days => $3), 'verified', 100)`,
      [userId, seed, day],
    );
  }
  await withTransaction(pool, (client) => advanceReferral(client, userId, NOW));
}

async function ledger(userId: string) {
  const result = await pool.query<{ currency: string; amount: number; pending: boolean }>(
    `SELECT currency, amount::int AS amount, available_at > now() AS pending FROM ledger_entries
     WHERE user_id = $1 AND reason = 'referral' ORDER BY currency`,
    [userId],
  );
  return result.rows;
}

async function statusOf(referredId: string) {
  return (await pool.query('SELECT status, block_reason FROM referrals WHERE referred_id = $1', [referredId])).rows[0];
}

/** A referrer with a code, and a friend who claimed it. */
async function invited(country = ON, friendOptions: Parameters<typeof player>[1] = {}, referrerOptions: Parameters<typeof player>[1] = {}) {
  const referrer = await player(country, referrerOptions);
  const friend = await player(country, friendOptions);
  const { code } = await summary(referrer);
  expect((await claim(friend, code)).statusCode).toBe(200);
  return { referrer, friend };
}

describe('codes and links', () => {
  it('stay off while the flag is off', async () => {
    const user = await player(OFF);
    expect(await summary(user)).toMatchObject({ enabled: false, code: null, link: null });
    expect((await claim(await player(OFF), 'ABCDEFG')).json().error).toBe('referrals_off');
  });

  it('give each player one readable code and a Play Store link carrying it', async () => {
    const user = await player();
    const first = await summary(user);
    expect(first.code).toMatch(/^[A-HJ-NP-Z2-9]{7}$/);
    expect(first.link).toContain(`&referrer=${encodeURIComponent(`gr_code=${first.code}`)}`);
    expect((await summary(user)).code).toBe(first.code);
    expect(first).toMatchObject({ reward_kobo: 100000, play_days_needed: 3, monthly_cap: 10 });
  });
});

describe('claiming', () => {
  it('refuses an unknown code, your own code (flagged), and a second claim', async () => {
    const user = await player();
    expect((await claim(user, 'ZZZZZZZ')).json().error).toBe('unknown_code');
    const own = (await summary(user)).code;
    expect((await claim(user, own)).json().error).toBe('self_referral');
    const flags = await pool.query(`SELECT signal FROM risk_flags WHERE user_id = $1`, [user]);
    expect(flags.rows.map((r) => r.signal)).toContain('self_referral');
    const { friend } = await invited();
    expect((await claim(friend, (await summary(await player())).code)).json().error).toBe('already_referred');
  });

  it('only soon after sign-up', async () => {
    const friend = await player();
    await pool.query(`UPDATE users SET created_at = now() - interval '8 days' WHERE id = $1`, [friend]);
    expect((await claim(friend, (await summary(await player())).code)).json().error).toBe('claim_window_passed');
  });

  it('blocks and flags a claim from the same device', async () => {
    const device = randomUUID();
    const referrer = await player(ON, { device });
    const friend = await player(ON, { device });
    expect((await claim(friend, (await summary(referrer)).code)).json()).toEqual({ status: 'blocked' });
    expect(await statusOf(friend)).toEqual({ status: 'blocked', block_reason: 'same_device' });
    const flags = await pool.query(`SELECT count(*)::int AS n FROM risk_flags WHERE signal = 'same_device_referral' AND user_id = ANY($1)`, [[referrer, friend]]);
    expect(flags.rows[0].n).toBe(2);
  });
});

describe('qualifying and paying', () => {
  it('waits for 3 play days, then pays both as pending RP, once', async () => {
    const { referrer, friend } = await invited();
    await playOnDays(friend, 2);
    expect(await statusOf(friend)).toMatchObject({ status: 'joined' });
    expect(await ledger(referrer)).toEqual([]);
    await playOnDays(friend, 3);
    expect(await statusOf(friend)).toMatchObject({ status: 'paid' });
    expect(await ledger(referrer)).toEqual([{ currency: 'RP', amount: 1000, pending: true }]);
    expect(await ledger(friend)).toEqual([{ currency: 'RP', amount: 200, pending: true }]);
    await withTransaction(pool, (client) => advanceReferral(client, friend, NOW));
    expect(await ledger(referrer)).toHaveLength(1);
    expect((await summary(referrer)).friends[0]).toMatchObject({ status: 'paid' });
  });

  it('a friend under 18, or without a verified phone, never counts', async () => {
    const minor = await invited(ON, { adultFrom: NOT_YET_ADULT });
    await playOnDays(minor.friend, 3);
    expect(await statusOf(minor.friend)).toMatchObject({ block_reason: 'friend_under_18' });
    expect(await ledger(minor.referrer)).toEqual([]);
    const unverified = await invited(ON, { verified: false });
    await playOnDays(unverified.friend, 3);
    expect(await statusOf(unverified.friend)).toMatchObject({ block_reason: 'phone_not_verified' });
  });

  it('an under-18 referrer gets XP, never RP', async () => {
    const { referrer, friend } = await invited(ON, {}, { adultFrom: NOT_YET_ADULT });
    await playOnDays(friend, 3);
    // XP is never held for review; only RP waits.
    expect(await ledger(referrer)).toEqual([{ currency: 'XP', amount: 50, pending: false }]);
    expect(await ledger(friend)).toEqual([{ currency: 'RP', amount: 200, pending: true }]);
  });

  it('stops at the monthly cap per referrer', async () => {
    const referrer = await player(CAP1);
    const { code } = await summary(referrer);
    const first = await player(CAP1);
    const second = await player(CAP1);
    await claim(first, code);
    await claim(second, code);
    await playOnDays(first, 3);
    await playOnDays(second, 3);
    expect(await statusOf(first)).toMatchObject({ status: 'paid' });
    expect(await statusOf(second)).toEqual({ status: 'blocked', block_reason: 'monthly_cap' });
    expect(await ledger(referrer)).toHaveLength(1);
  });

  it('blocks a referral when both share a payout account', async () => {
    const { referrer, friend } = await invited();
    const hash = randomUUID();
    await pool.query(
      `INSERT INTO payout_destinations (user_id, method, details_hash, status) VALUES ($1, 'airtime', $2, 'removed'), ($3, 'airtime', $2, 'verified')`,
      [referrer, hash, friend],
    );
    await playOnDays(friend, 3);
    expect(await statusOf(friend)).toMatchObject({ block_reason: 'shared_payout_account' });
  });

  it('waits for the RP rate, then the job pays', async () => {
    const { referrer, friend } = await invited(TBD);
    await playOnDays(friend, 3);
    expect(await statusOf(friend)).toMatchObject({ status: 'qualified' });
    expect(await ledger(referrer)).toEqual([]);
    const live = (await getLiveConfig(pool, TBD))!.config;
    await publishConfig(pool, { country: TBD, config: { ...live, rp_to_minor_unit_rate: { rp: 1, minor_units: 100 } }, actor: 'test' });
    expect(await payWaitingReferrals(pool, NOW)).toBeGreaterThanOrEqual(1);
    expect(await statusOf(friend)).toMatchObject({ status: 'paid' });
    expect(await ledger(referrer)).toEqual([{ currency: 'RP', amount: 1000, pending: true }]);
  });
});

describe('Sample cheat: a 5-account referral ring (M6 done-when)', () => {
  it('friends sharing one device are flagged with the inviter, their referrals are blocked and nothing is paid', async () => {
    const referrer = await player(ON);
    const { code } = await summary(referrer);
    const farm = randomUUID();
    const friends: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const friend = await player(ON, { device: farm });
      expect((await claim(friend, code)).statusCode).toBe(200);
      friends.push(friend);
    }
    const flagged = await pool.query<{ user_id: string }>(`SELECT DISTINCT user_id FROM risk_flags WHERE signal = 'referral_ring' AND user_id = ANY($1)`, [[referrer, ...friends]]);
    expect(flagged.rows.length).toBe(6);
    const reasons = await pool.query<{ reasons: string[] }>(`SELECT reasons FROM risk_flags WHERE signal = 'referral_ring' AND user_id = $1`, [referrer]);
    expect(reasons.rows[0]!.reasons[0]).toMatch(/friends invited by the same player share devices or payout accounts/);
    const held = await pool.query('SELECT risk_state FROM users WHERE id = $1', [referrer]);
    expect(held.rows[0].risk_state).not.toBe('ok');
    for (const friend of friends) {
      await playOnDays(friend, 3);
      expect(await statusOf(friend)).toMatchObject({ status: 'blocked' });
    }
    expect(await ledger(referrer)).toEqual([]);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, NOT_YET_ADULT, appPool, insertUser } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { prizeAmounts, settleDuePools, settlePool } from './prizes.service.js';
import { walletFor } from '../profile/profile.service.js';

const secret = randomBytes(32);
const up = async () => {};
// A past week, so no other test's rounds fall inside it.
const START = '2025-01-06T00:00:00Z';
const END = '2025-01-13T00:00:00Z';
const AFTER = Date.parse('2025-01-14T00:00:00Z');

let pool: pg.Pool;
let app: FastifyInstance;
let admin: Record<string, string>;
let sponsorId: string;
let countryN = 0;

beforeAll(async () => {
  pool = appPool();
  app = buildApp({
    checks: { postgres: up, redis: up },
    prizes: { pool, jwtSecret: secret, now: () => AFTER },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now: () => AFTER },
  });
  admin = await staffHeaders(pool, 'admin');
  sponsorId = (await pool.query<{ id: string }>(`INSERT INTO sponsors (name) VALUES ('Test Brand') RETURNING id`)).rows[0]!.id;
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

/** Each test gets its own country, so its standings are only its own players. */
async function freshCountry(): Promise<string> {
  countryN += 1;
  const country = `P${String.fromCharCode(64 + countryN)}`;
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, { country, config: nigeria, actor: 'test' });
  return country;
}

async function player(country: string, adultFrom: string = ADULT) {
  const userId = await insertUser(pool, adultFrom);
  await pool.query('UPDATE users SET country = $2 WHERE id = $1', [userId, country]);
  return userId;
}

async function round(
  userId: string,
  score: number,
  at: string,
  extra: { offline?: boolean; boosts?: string[]; ranked?: number } = {},
) {
  const seed = randomBytes(8).toString('hex');
  await pool.query(
    `INSERT INTO round_seeds (seed, user_id, puzzle_type, start_level, generator, rules_version, offline, expires_at)
     VALUES ($1, $2, 'what_comes_next', 2, 1, 1, $3, now() + interval '1 day')`,
    [seed, userId, extra.offline ?? false],
  );
  await pool.query(
    `INSERT INTO rounds (user_id, seed, puzzle_type, generator, rules_version, start_level, moves, boosts_used,
                         payload_hash, played_offline, server_received_at, status, server_score, ranked_score)
     VALUES ($1, $2, 'what_comes_next', 1, 1, 2, '[]', $3, 'h', $4, $5, 'verified', $6, $7)`,
    [userId, seed, JSON.stringify(extra.boosts ?? []), extra.offline ?? false, at, score, extra.ranked ?? null],
  );
}

async function newPool(country: string, overrides: Record<string, unknown> = {}) {
  const response = await app.inject({
    method: 'POST',
    url: '/admin/prize-pools',
    headers: admin,
    payload: {
      sponsor_id: sponsorId,
      country,
      mode: 'quick',
      title: 'Weekly Quick Round prize',
      rules: 'Best single online round in the week wins. Adults only.',
      period_start: START,
      period_end: END,
      total_rp: 1000,
      winners_count: 3,
      payout_split: [5000, 3000, 2000],
      ...overrides,
    },
  });
  expect(response.statusCode, response.body).toBe(201);
  const id = response.json().id as string;
  await app.inject({ method: 'POST', url: `/admin/prize-pools/${id}/status`, headers: admin, payload: { status: 'live' } });
  return id;
}

async function rpOf(userId: string) {
  const result = await pool.query<{ total: string | null; pending: string | null }>(
    `SELECT SUM(amount) AS total, SUM(amount) FILTER (WHERE available_at > now()) AS pending
     FROM ledger_entries WHERE user_id = $1 AND currency = 'RP'`,
    [userId],
  );
  return { total: Number(result.rows[0]!.total ?? 0), pending: Number(result.rows[0]!.pending ?? 0) };
}

describe('prize amounts', () => {
  it('never add up to more than the pool', () => {
    expect(prizeAmounts({ total_rp: 1000, payout_split: [3334, 3333, 3333], winners_count: 3 })).toEqual([333, 333, 333]);
    expect(prizeAmounts({ total_rp: 7, payout_split: [5000, 5000], winners_count: 2 })).toEqual([3, 3]);
  });
});

describe('settling a Quick Round pool', () => {
  it('ranks best single rounds, breaks ties by the earliest finish, pays pending RP once', async () => {
    const country = await freshCountry();
    const [a, b, c, d] = [await player(country), await player(country), await player(country), await player(country)];
    await round(a, 900, '2025-01-07T10:00:00Z');
    await round(a, 1500, '2025-01-08T10:00:00Z');
    await round(b, 1500, '2025-01-09T10:00:00Z'); // same best as a, later: second
    await round(c, 1200, '2025-01-07T09:00:00Z');
    await round(d, 1100, '2025-01-10T09:00:00Z'); // fourth: no prize
    const id = await newPool(country);
    const awards = await settlePool(pool, id, { nowMs: AFTER, actor: 'test' });
    expect(awards.map((w) => [w.user_id, w.rank, w.rp_amount])).toEqual([
      [a, 1, 500],
      [b, 2, 300],
      [c, 3, 200],
    ]);
    expect(await rpOf(a)).toEqual({ total: 500, pending: 500 });
    expect(await rpOf(d)).toEqual({ total: 0, pending: 0 });

    // Settling again gives the same winners and pays nothing more.
    const again = await settlePool(pool, id, { nowMs: AFTER, actor: 'test' });
    expect(again).toEqual(awards);
    expect(await rpOf(a)).toEqual({ total: 500, pending: 500 });
  });

  it('skips ineligible players: under-18, frozen, offline and boosted rounds, rounds outside the week', async () => {
    const country = await freshCountry();
    const minor = await player(country, NOT_YET_ADULT);
    const frozen = await player(country);
    const offline = await player(country);
    const boosted = await player(country);
    const late = await player(country);
    const fair = await player(country);
    await pool.query('UPDATE users SET wallet_frozen_at = now() WHERE id = $1', [frozen]);
    await round(minor, 5000, '2025-01-07T10:00:00Z');
    await round(frozen, 4000, '2025-01-07T10:00:00Z');
    await round(offline, 3000, '2025-01-07T10:00:00Z', { offline: true });
    await round(boosted, 2500, '2025-01-07T10:00:00Z', { boosts: ['plus_seconds'] });
    await round(late, 2400, '2025-01-13T00:00:01Z');
    await round(fair, 100, '2025-01-07T10:00:00Z');
    const id = await newPool(country, { winners_count: 1, payout_split: [10000] });
    const awards = await settlePool(pool, id, { nowMs: AFTER, actor: 'test' });
    expect(awards).toEqual([{ rank: 1, user_id: fair, score: 100, rp_amount: 1000 }]);
    expect((await rpOf(minor)).total).toBe(0);
  });

  it('a continued round ranks by its score at Game Over', async () => {
    const country = await freshCountry();
    const continued = await player(country);
    const steady = await player(country);
    await round(continued, 2000, '2025-01-07T10:00:00Z', { ranked: 400 });
    await round(steady, 900, '2025-01-07T11:00:00Z');
    const id = await newPool(country, { winners_count: 1, payout_split: [10000] });
    expect((await settlePool(pool, id, { nowMs: AFTER, actor: 'test' }))[0]!.user_id).toBe(steady);
  });

  it('can rank by weekly total when the country says so', async () => {
    const country = await freshCountry();
    const grinder = await player(country);
    const star = await player(country);
    await round(grinder, 600, '2025-01-07T10:00:00Z');
    await round(grinder, 600, '2025-01-08T10:00:00Z');
    await round(star, 1000, '2025-01-07T10:00:00Z');
    const id = await newPool(country, { quick_method: 'weekly_total', winners_count: 1, payout_split: [10000] });
    expect((await settlePool(pool, id, { nowMs: AFTER, actor: 'test' }))[0]!.user_id).toBe(grinder);
  });

  it('the console preview shows the live leaderboard before settling and the credited winners after', async () => {
    const country = await freshCountry();
    const [a, b] = [await player(country), await player(country)];
    await round(a, 1500, '2025-01-08T10:00:00Z');
    await round(b, 900, '2025-01-09T10:00:00Z');
    const id = await newPool(country);
    const preview = (await app.inject({ method: 'GET', url: `/admin/prize-pools/${id}/preview`, headers: admin })).json();
    expect(preview.standings.map((s: { user_id: string; prize_rp: number }) => [s.user_id, s.prize_rp])).toEqual([[a, 500], [b, 300]]);
    expect(preview).toMatchObject({ winners: [], credited_rp: 0 });
    await settlePool(pool, id, { nowMs: AFTER, actor: 'test' });
    const after = (await app.inject({ method: 'GET', url: `/admin/prize-pools/${id}/preview`, headers: admin })).json();
    expect(after.standings).toEqual([]);
    expect(after.winners.map((w: { user_id: string; rank: number; rp_amount: number }) => [w.user_id, w.rank, w.rp_amount])).toEqual([[a, 1, 500], [b, 2, 300]]);
    expect(after.credited_rp).toBe(800);
  });

  it('refuses to settle before the end, and the job settles due pools', async () => {
    const country = await freshCountry();
    const winner = await player(country);
    await round(winner, 700, '2025-01-07T10:00:00Z');
    const id = await newPool(country, { winners_count: 1, payout_split: [10000] });
    await expect(settlePool(pool, id, { nowMs: Date.parse('2025-01-10T00:00:00Z'), actor: 'test' })).rejects.toThrow(
      'not_finished',
    );
    expect(await settleDuePools(pool, AFTER)).toBeGreaterThanOrEqual(1);
    const status = await pool.query('SELECT status FROM prize_pools WHERE id = $1', [id]);
    expect(status.rows[0].status).toBe('settled');
    const audit = await pool.query(`SELECT actor FROM audit_log WHERE entity = 'prize_pool' AND entity_id = $1 ORDER BY at`, [id]);
    expect(audit.rows.map((r) => r.actor)).toContain('system:settle-prize-pools');
  });
});

describe('settling a Daily Puzzle pool', () => {
  it('ranks by the fastest rank time, ties by the earliest finish', async () => {
    const country = await freshCountry();
    const date = '2025-01-08';
    const number = 800000 + Math.floor(Math.random() * 100000);
    await pool.query(
      `INSERT INTO daily_puzzles (date, number, seed, generator, rules_version) VALUES ($1, $2, 'abcdefabcdefabcd', 1, 1)
       ON CONFLICT (date) DO NOTHING`,
      [date, number],
    );
    const fast = await player(country);
    const tie = await player(country);
    const slow = await player(country);
    for (const [user, rank, at] of [
      [fast, 40000, '2025-01-08T09:00:00Z'],
      [tie, 40000, '2025-01-08T10:00:00Z'],
      [slow, 90000, '2025-01-08T08:00:00Z'],
    ] as const) {
      await pool.query(
        `INSERT INTO daily_attempts (user_id, date, country, started_at, submitted_at, status, rank_time_ms)
         VALUES ($1, $2, $3, $4, $4, 'finished', $5)`,
        [user, date, country, at, rank],
      );
    }
    const id = await newPool(country, { mode: 'daily', winners_count: 2, payout_split: [6000, 4000] });
    const awards = await settlePool(pool, id, { nowMs: AFTER, actor: 'test' });
    expect(awards.map((w) => w.user_id)).toEqual([fast, tie]);
  });
});

describe('players and staff', () => {
  const auth = async (userId: string) => ({
    authorization: `Bearer ${await new SignJWT({ sid: randomUUID() })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setExpirationTime('5m')
      .sign(secret)}`,
  });

  it('players see live pools with their place; under-18s see the board, adults only for prizes', async () => {
    const country = await freshCountry();
    const adult = await player(country);
    const minor = await player(country, NOT_YET_ADULT);
    const nowish = new Date(AFTER - 3600_000).toISOString();
    await round(adult, 800, nowish);
    const id = await newPool(country, { period_end: new Date(AFTER + 86400_000).toISOString() });
    const live = (await app.inject({ method: 'GET', url: '/v1/prizes/live', headers: await auth(adult) })).json();
    expect(live.pools[0]).toMatchObject({ id, sponsor: 'Test Brand', prizes: [500, 300, 200], you: { rank: 1 } });
    const minorView = (await app.inject({ method: 'GET', url: '/v1/prizes/live', headers: await auth(minor) })).json();
    expect(minorView).toMatchObject({ adults_only: true });
    expect(minorView.pools[0].you).toBeNull();
    const details = (await app.inject({ method: 'GET', url: `/v1/prizes/${id}`, headers: await auth(adult) })).json();
    expect(details.top[0]).toMatchObject({ rank: 1, score: 800, is_you: true });
  });

  it('the wallet lists live pools with their start, so a prize that has not started can say when (M7b states)', async () => {
    const country = await freshCountry();
    const adult = await player(country);
    const start = new Date(AFTER + 86400_000).toISOString();
    const id = await newPool(country, { period_start: start, period_end: new Date(AFTER + 7 * 86400_000).toISOString() });
    const wallet = await walletFor(pool, { userId: adult, nowMs: AFTER });
    const line = wallet.prize_pools.find((p) => p.id === id);
    expect(line).toBeDefined();
    expect(new Date(line!.period_start).toISOString()).toBe(start);
  });

  it('winners see a notice on Home', async () => {
    const country = await freshCountry();
    const winner = await player(country);
    await round(winner, 500, '2025-01-07T10:00:00Z');
    const id = await newPool(country, { winners_count: 1, payout_split: [10000] });
    await settlePool(pool, id, { nowMs: AFTER, actor: 'test' });
    const notices = await app.inject({
      method: 'GET',
      url: `/v1/notices?since=${encodeURIComponent('2024-01-01T00:00:00Z')}`,
      headers: await auth(winner),
    });
    expect(notices.json().notices[0]).toMatchObject({ kind: 'prize', rank: 1, rp: 1000 });
  });

  it('staff can\'t create a split over 100% or that doesn\'t match the winners; viewers can\'t create', async () => {
    const country = await freshCountry();
    const base = {
      sponsor_id: sponsorId, country, mode: 'quick', title: 'Bad pool', rules: 'Some rules for the pool.',
      period_start: START, period_end: END, total_rp: 100,
    };
    const over = await app.inject({ method: 'POST', url: '/admin/prize-pools', headers: admin, payload: { ...base, winners_count: 2, payout_split: [6000, 5000] } });
    expect(over.json().error).toBe('split_over_100_percent');
    const mismatch = await app.inject({ method: 'POST', url: '/admin/prize-pools', headers: admin, payload: { ...base, winners_count: 3, payout_split: [5000, 5000] } });
    expect(mismatch.json().error).toBe('split_must_match_winners');
    const viewer = await staffHeaders(pool, 'viewer');
    const denied = await app.inject({ method: 'POST', url: '/admin/prize-pools', headers: viewer, payload: { ...base, winners_count: 1, payout_split: [10000] } });
    expect(denied.statusCode).toBe(403);
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, appPool, insertUser } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { credit } from '../ledger/ledger.service.js';
import { dailyMetrics } from './metrics.service.js';

// Daily metrics (M7b step 6). Country code QM is used only here.
const COUNTRY = 'QM';
const up = async () => {};
// Noon in Lagos on 10 Jan 2026; the cohort signs up on 1 Dec 2025.
const NOW = Date.parse('2026-01-10T11:00:00Z');
const SIGNUP = '2025-12-01T10:00:00Z';
const day = (offset: number, hour = 10) => new Date(Date.parse(SIGNUP) + offset * 86400_000 + (hour - 10) * 3600_000).toISOString();

let pool: pg.Pool;
let app: FastifyInstance;
let staffId: string;

async function player(createdAt = SIGNUP) {
  const id = await insertUser(pool, ADULT);
  await pool.query('UPDATE users SET country = $2, created_at = $3 WHERE id = $1', [id, COUNTRY, createdAt]);
  return id;
}

async function seen(userId: string, at: string) {
  await pool.query(`INSERT INTO analytics_events (user_id, name, client_at, received_at) VALUES ($1, 'app_open', $2, $2)`, [userId, at]);
}

async function round(userId: string, at: string) {
  const seed = randomBytes(8).toString('hex');
  await pool.query(
    `INSERT INTO round_seeds (seed, user_id, puzzle_type, start_level, generator, rules_version, offline, expires_at)
     VALUES ($1, $2, 'what_comes_next', 2, 1, 1, false, now() + interval '1 day')`,
    [seed, userId],
  );
  await pool.query(
    `INSERT INTO rounds (user_id, seed, puzzle_type, generator, rules_version, start_level, moves, payload_hash, played_offline,
                         server_received_at, status, server_score)
     VALUES ($1, $2, 'what_comes_next', 1, 1, 2, '[]', 'h', false, $3, 'verified', 100)`,
    [userId, seed, at],
  );
}


beforeAll(async () => {
  pool = appPool();
  app = buildApp({ checks: { postgres: up, redis: up }, admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now: () => NOW } });
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, { country: COUNTRY, config: nigeria, actor: 'test' });
  await staffHeaders(pool, 'admin');
  staffId = (await pool.query<{ id: string }>('SELECT id FROM staff_users LIMIT 1')).rows[0]!.id;

  // Three players sign up on 1 Dec. A comes back on day 1 and day 30 (app
  // events); B plays a round on day 1 only; C never returns.
  const [a, b] = [await player(), await player()];
  await player();
  await seen(a, day(1));
  await seen(a, day(30));
  await round(b, day(1));
  await credit(pool, {
    userId: b, currency: 'RP', amount: 40, reason: 'round', refType: 'round', refId: randomUUID(),
    policy: { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' },
  });
  // A late-evening event in UTC that is already the next day in Lagos.
  await seen(b, '2025-12-02T23:30:00Z');
  // ₦10,000 of AdMob income on 2 Dec.
  await pool.query(
    `INSERT INTO ad_revenue_daily (day, network, country, amount_usd_micros, usd_to_kobo, entered_by) VALUES ('2025-12-02', 'admob', $1, 10000000, 100000, $2)`,
    [COUNTRY, staffId],
  );
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('daily metrics', () => {
  it('counts active players from app events or verified rounds, on Lagos days', async () => {
    const m = await dailyMetrics(pool, COUNTRY, NOW, { from: '2025-12-01', to: '2025-12-31' });
    const d = (date: string) => m.days.find((x) => x.day === date)!;
    expect(m.timezone).toBe('Africa/Lagos');
    expect(d('2025-12-01')).toMatchObject({ new_players: 3 });
    expect(d('2025-12-02')).toMatchObject({ active_players: 2, rounds: 1 });
    // Ledger rows always carry the real time (append-only), so the 40 RP is on today.
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
    const now = await dailyMetrics(pool, COUNTRY, Date.now(), { from: today, to: today });
    expect(now.days[0]).toMatchObject({ day: today, rp_earned: 40 });
    expect(d('2025-12-03').active_players).toBe(1); // 23:30 UTC on the 2nd is 00:30 in Lagos.
    expect(d('2025-12-31').active_players).toBe(1);
  });

  it('ad income per active player and the payout ratio come from server money records', async () => {
    const m = await dailyMetrics(pool, COUNTRY, NOW, { from: '2025-12-01', to: '2025-12-31' });
    const d2 = m.days.find((x) => x.day === '2025-12-02')!;
    expect(d2.ad_income_kobo).toBe(1000000);
    expect(d2.ad_income_per_active_kobo).toBe(500000);
    expect(m.totals).toMatchObject({ ad_income_kobo: 1000000, payouts_kobo: 0, payout_ratio_bp: 0, ad_free_pass: 'not_in_v1' });
    const none = await dailyMetrics(pool, COUNTRY, NOW, { from: '2025-12-05', to: '2025-12-06' });
    expect(none.totals.payout_ratio_bp).toBeNull();
  });

  it('retention by sign-up day, including players who never withdrew', async () => {
    const m = await dailyMetrics(pool, COUNTRY, NOW, { from: '2025-12-01', to: '2025-12-31' });
    expect(m.cohorts).toEqual([
      { cohort: '2025-12-01', players: 3, d1: 2, d7: 0, d30: 1, never_withdrew: 3, d30_never_withdrew: 1, d30_complete: true },
    ]);
    expect(m.totals).toMatchObject({ d1_bp: 6667, d30_bp: 3333, d30_never_withdrew_bp: 3333 });
  });

  it('the console page is for staff only', async () => {
    expect((await app.inject({ method: 'GET', url: '/admin/metrics' })).statusCode).toBe(401);
    const viewer = await staffHeaders(pool, 'viewer');
    const response = await app.inject({ method: 'GET', url: `/admin/metrics?country=${COUNTRY}&from=2025-12-01&to=2025-12-31`, headers: viewer });
    expect(response.statusCode).toBe(200);
    expect(response.json().cohorts[0].players).toBe(3);
    expect(JSON.stringify(response.json())).not.toMatch(/phone|user_id|\+234/);
  });
});

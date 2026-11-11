import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { Redis } from 'ioredis';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { EVENT_NAMES } from './profile.routes.js';
import { ADULT, NOT_YET_ADULT, appPool, insertUser } from '../../test/db.js';
import { encryptPhone } from '../auth/phone.js';
import { getLiveConfig } from '../config/config.service.js';
import { credit, getBalance } from '../ledger/ledger.service.js';
import { cleanName, isAcceptableName } from './display-name.js';
import { levelFor } from './level.js';
import { homeFor } from './profile.service.js';

const secret = randomBytes(32);
const phoneKey = randomBytes(32);
const up = async () => {};
const policy = { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' };

let pool: pg.Pool;
let redis: Redis;
let app: FastifyInstance;

beforeAll(() => {
  pool = appPool();
  redis = new Redis(process.env.REDIS_URL!);
  app = buildApp({
    checks: { postgres: up, redis: up },
    rounds: { pool, redis, jwtSecret: secret, phoneEncryptionKey: phoneKey },
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
  redis.disconnect();
});

const token = (userId: string) =>
  new SignJWT({ sid: 'test' }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setExpirationTime('5m').sign(secret);

async function call(method: 'GET' | 'PUT' | 'POST', url: string, userId?: string, payload?: object) {
  const headers: Record<string, string> = userId ? { authorization: `Bearer ${await token(userId)}` } : {};
  return app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
}

const addRp = (userId: string, amount: number) =>
  credit(pool, { userId, currency: 'RP', amount, reason: 'prize_award', refType: 'prize_award', refId: randomUUID(), policy });

describe('levels', () => {
  const curve = [100, 250, 450];

  it.each([
    [0, 1, 0, 100],
    [99, 1, 99, 100],
    [100, 2, 0, 150],
    [300, 3, 50, 200],
  ])('%i XP is level %i', (xp, level, into, next) => {
    expect(levelFor(xp, curve)).toEqual({ level, into_level: into, for_next: next });
  });

  it('stops at the top of the curve', () => {
    expect(levelFor(9999, curve)).toMatchObject({ level: 4, for_next: null });
  });
});

describe('display names', () => {
  const rules = { min_length: 3, max_length: 20, max_digit_run: 4, blocked_words: ['admin', 'fuck'] };

  it.each(['Ada', 'Mama Tolu', 'chidi_k', 'Z.A', 'Tolu 2024', 'Adéwálé'])('accepts %s', (name) => {
    expect(isAcceptableName(name, rules)).toBe(true);
  });

  it.each([
    ['too short', 'Al'],
    ['too long', 'a'.repeat(21)],
    ['a phone number', '08031234567'],
    ['five digits in a row', 'Tolu 12345'],
    ['a number hidden in a name', 'call0803123'],
    ['symbols', 'Ada!'],
    ['a blocked word', 'superADMIN'],
    ['a look-alike generated name', 'Player 4821'],
  ])('rejects %s', (_label, name) => {
    expect(isAcceptableName(name, rules)).toBe(false);
  });

  it('allows digit groups of four separated by letters', () => {
    expect(isAcceptableName('Ada1234b', rules)).toBe(true);
  });

  it('tidies spaces', () => {
    expect(cleanName('  Mama   Tolu ')).toBe('Mama Tolu');
  });

  it('saves a good name and it reaches Home', async () => {
    const userId = await insertUser(pool, ADULT);
    expect((await call('PUT', '/v1/profile/name', userId, { name: 'Mama Tolu' })).statusCode).toBe(200);
    expect((await call('GET', '/v1/home', userId)).json().display_name).toBe('Mama Tolu');
  });

  it('refuses a bad name and keeps the old one', async () => {
    const userId = await insertUser(pool, ADULT);
    const response = await call('PUT', '/v1/profile/name', userId, { name: '08031234567' });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('name_not_allowed');
    expect((await call('GET', '/v1/home', userId)).json().display_name).toMatch(/^Player \d{4}$/);
  });

  it('applies the Nigeria config rules', async () => {
    const config = (await getLiveConfig(pool, 'NG'))!.config;
    expect(config.display_names.max_digit_run).toBe(4);
  });
});

describe('Home data', () => {
  it('shows level, XP and wallet for an adult', async () => {
    const userId = await insertUser(pool, ADULT);
    await credit(pool, { userId, currency: 'XP', amount: 250, reason: 'adjustment', refType: 'adjustment', refId: randomUUID(), policy });
    await addRp(userId, 40);
    const home = (await call('GET', '/v1/home', userId)).json();
    expect(home).toMatchObject({ level: 3, into_level: 0, is_adult: true, wallet: { pending: 40, available: 0 } });
    expect(home.per_type).toHaveLength(3);
    expect(home.per_type[0]).toMatchObject({ level: 2, best: 0 });
  });

  it('gives an under-18 no wallet at all', async () => {
    const userId = await insertUser(pool, NOT_YET_ADULT);
    const home = (await call('GET', '/v1/home', userId)).json();
    expect(home.is_adult).toBe(false);
    expect(home.wallet).toBeNull();
    expect((await call('GET', '/v1/wallet', userId)).statusCode).toBe(403);
  });

  it('shows only the last four digits of the phone', async () => {
    const userId = await insertUser(pool, ADULT);
    await pool.query('UPDATE users SET phone_encrypted = $1 WHERE id = $2', [encryptPhone(phoneKey, '+2348031234567'), userId]);
    const home = await homeFor(pool, { userId, nowMs: Date.now(), phoneKey });
    expect(home.phone_last4).toBe('4567');
    expect(JSON.stringify(home)).not.toContain('803123');
  });

  it.each([
    ['2031-05-14T06:30:00Z', 7],
    ['2031-05-14T22:59:00Z', 23],
    ['2031-05-14T23:00:00Z', 0],
  ])('reports the Lagos hour at %s', async (time, hour) => {
    const userId = await insertUser(pool, ADULT);
    expect((await homeFor(pool, { userId, nowMs: Date.parse(time), phoneKey })).local_hour).toBe(hour);
  });

  it('needs a session', async () => {
    expect((await call('GET', '/v1/home')).statusCode).toBe(401);
  });
});

describe('wallet', () => {
  it('matches the ledger and says when pending RP is released', async () => {
    const userId = await insertUser(pool, ADULT);
    await addRp(userId, 55);
    const wallet = (await call('GET', '/v1/wallet', userId)).json();
    const balance = await getBalance(pool, userId, 'RP');
    expect(wallet).toMatchObject({ available: balance.available, pending: balance.pending, frozen: false });
    expect(wallet.next_release_at).toBeTruthy();
  });

  it('reports a frozen wallet', async () => {
    const userId = await insertUser(pool, ADULT);
    await pool.query('UPDATE users SET wallet_frozen_at = now() WHERE id = $1', [userId]);
    expect((await call('GET', '/v1/wallet', userId)).json().frozen).toBe(true);
  });
});

describe('settings', () => {
  it('starts with defaults and saves partial changes', async () => {
    const userId = await insertUser(pool, ADULT);
    expect((await call('GET', '/v1/settings', userId)).json()).toEqual({ large_text: false, calm_mode: false, sound: true, haptics: true, music: true });
    await call('PUT', '/v1/settings', userId, { large_text: true });
    await call('PUT', '/v1/settings', userId, { sound: false });
    await call('PUT', '/v1/settings', userId, { music: false });
    expect((await call('GET', '/v1/settings', userId)).json()).toEqual({ large_text: true, calm_mode: false, sound: false, haptics: true, music: false });
  });

  it('refuses unknown settings', async () => {
    const userId = await insertUser(pool, ADULT);
    expect((await call('PUT', '/v1/settings', userId, { surprise: true })).statusCode).toBe(400);
  });
});

describe('events', () => {
  /** A player who accepted the Terms and Privacy Policy at sign-up. */
  async function consented() {
    const userId = await insertUser(pool, ADULT);
    await pool.query(`INSERT INTO user_consents (user_id, document, version) VALUES ($1, 'terms', 'test'), ($1, 'privacy', 'test')`, [userId]);
    return userId;
  }

  it('stores allowed events', async () => {
    const userId = await consented();
    const response = await call('POST', '/v1/events', userId, {
      events: [{ name: 'round_finish', at_ms: Date.now(), props: { type: 'rotate_fit', value: 3 } }],
    });
    expect(response.statusCode).toBe(204);
    const rows = await pool.query('SELECT name, props FROM analytics_events WHERE user_id = $1', [userId]);
    expect(rows.rows).toEqual([{ name: 'round_finish', props: { type: 'rotate_fit', value: 3 } }]);
  });

  it.each([
    ['an unknown event', { name: 'phone_number', at_ms: 1 }],
    ['an unexpected property', { name: 'app_open', at_ms: 1, props: { phone: '0803' } }],
  ])('refuses %s', async (_label, event) => {
    const userId = await insertUser(pool, ADULT);
    expect((await call('POST', '/v1/events', userId, { events: [event] })).statusCode).toBe(400);
  });

  it('respects consent: without the Privacy Policy accepted, nothing is stored', async () => {
    const userId = await insertUser(pool, ADULT);
    const response = await call('POST', '/v1/events', userId, { events: [{ name: 'app_open', at_ms: Date.now() }] });
    expect(response.statusCode).toBe(204);
    const rows = await pool.query('SELECT count(*)::int AS n FROM analytics_events WHERE user_id = $1', [userId]);
    expect(rows.rows[0].n).toBe(0);
  });

  it.each([
    ['a phone number', '08031234567'],
    ['an email', 'ada@example.com'],
    ['a full name', 'Ada Okafor'],
    ['something long', 'a'.repeat(41)],
  ])('refuses personal data in the type: %s', async (_label, type) => {
    const userId = await consented();
    const response = await call('POST', '/v1/events', userId, { events: [{ name: 'round_finish', at_ms: 1, props: { type } }] });
    expect(response.statusCode).toBe(400);
  });

  it('accepts the codes the app really sends', async () => {
    const userId = await consented();
    const events = ['what_comes_next', 'greatResult', 'home:p90', 'plus_seconds'].map((type) => ({ name: 'round_finish', at_ms: 1, props: { type } }));
    expect((await call('POST', '/v1/events', userId, { events })).statusCode).toBe(204);
  });

  it('money never comes from the app: no money event can be sent', async () => {
    for (const name of EVENT_NAMES) expect(name).not.toMatch(/rp|credit|payout|withdraw|revenue|cash|naira|kobo|ledger|prize/);
    const userId = await consented();
    for (const name of ['rp_credited', 'withdrawal_paid', 'ad_revenue', 'prize_award']) {
      expect((await call('POST', '/v1/events', userId, { events: [{ name, at_ms: 1 }] })).statusCode).toBe(400);
    }
  });

  it('feeds the retention view', async () => {
    const userId = await consented();
    const created = await pool.query<{ day: string }>(`SELECT (created_at AT TIME ZONE 'UTC')::date::text AS day FROM users WHERE id = $1`, [userId]);
    const nextDay = Date.parse(`${created.rows[0]!.day}T12:00:00Z`) + 86400000;
    await call('POST', '/v1/events', userId, { events: [{ name: 'app_open', at_ms: nextDay }] });
    const row = await pool.query<{ d1: number }>('SELECT d1 FROM metrics_retention WHERE cohort = $1', [created.rows[0]!.day]);
    expect(row.rows[0]!.d1).toBeGreaterThanOrEqual(1);
  });
});

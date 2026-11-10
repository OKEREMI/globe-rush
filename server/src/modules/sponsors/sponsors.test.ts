import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { Redis } from 'ioredis';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, NOT_YET_ADULT, appPool, insertUser } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { AdmobKeyStore } from '../ads/ssv.js';

const secret = randomBytes(32);
const up = async () => {};
const ON = 'QS';
const OFF = 'QO';

let pool: pg.Pool;
let redis: Redis;
let app: FastifyInstance;
let offsetMs = 0;

beforeAll(async () => {
  pool = appPool();
  redis = new Redis(process.env.REDIS_URL!);
  const now = () => Date.now() + offsetMs;
  app = buildApp({
    checks: { postgres: up, redis: up },
    rounds: { pool, redis, jwtSecret: secret, phoneEncryptionKey: randomBytes(32) },
    ads: { pool, jwtSecret: secret, ssv: { keyStore: new AdmobKeyStore(async () => []), adUnits: null }, now },
    sponsors: { pool, jwtSecret: secret, now },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now },
  });
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, {
    country: ON,
    config: { ...nigeria, challenges_per_day: 0, flags: { ...nigeria.flags, sponsored_videos: true } },
    actor: 'test',
  });
  await publishConfig(pool, { country: OFF, config: { ...nigeria, challenges_per_day: 0 }, actor: 'test' });
});

afterAll(async () => {
  await app.close();
  await pool.end();
  redis.disconnect();
});

async function newUser(country: string, adultFrom = ADULT): Promise<string> {
  const userId = await insertUser(pool, adultFrom);
  await pool.query('UPDATE users SET country = $2 WHERE id = $1', [userId, country]);
  return userId;
}

const auth = async (userId: string) => ({
  authorization: `Bearer ${await new SignJWT({ sid: randomUUID() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setExpirationTime('5m')
    .sign(secret)}`,
});

const as = async (userId: string, method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({ method, url, headers: await auth(userId), payload });

let adminHeaders: Record<string, string>;
const admin = async (method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({ method, url, headers: (adminHeaders ??= await staffHeaders(pool, 'admin')), payload });

async function campaign(country: string, overrides: Record<string, unknown> = {}) {
  const sponsor = await admin('POST', '/admin/sponsors', { name: `Brand ${randomUUID().slice(0, 6)}` });
  const created = await admin('POST', '/admin/sponsor-campaigns', {
    sponsor_id: sponsor.json().id,
    country,
    placement: 'continue',
    video_url: 'https://cdn.example.com/ad.mp4',
    video_ms: 15000,
    rp_per_view: 0,
    price_per_view_kobo: 2500,
    daily_cap_per_user: 2,
    budget_views: 100,
    budget_rp: 0,
    ...overrides,
  });
  expect(created.statusCode, created.body).toBe(201);
  const id = created.json().id as string;
  await admin('POST', `/admin/sponsor-campaigns/${id}/status`, { status: 'live' });
  return id;
}

async function startRound(userId: string): Promise<string> {
  const response = await as(userId, 'POST', '/v1/rounds/start', { generator: 1 });
  return response.json().seed as string;
}

async function rpRows(userId: string): Promise<number> {
  const result = await pool.query(
    `SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1 AND currency = 'RP'`,
    [userId],
  );
  return result.rows[0].n;
}

async function viewsUsed(id: string): Promise<number> {
  const result = await pool.query('SELECT views_used FROM sponsor_campaigns WHERE id = $1', [id]);
  return result.rows[0].views_used;
}

describe('sponsor continue videos', () => {
  it('while the flag is off, a continue always uses AdMob', async () => {
    await campaign(OFF);
    const userId = await newUser(OFF);
    const seed = await startRound(userId);
    const offer = await as(userId, 'POST', `/v1/rounds/${seed}/continue-offer`);
    expect(offer.json().source).toBe('admob');
    expect((await as(userId, 'GET', '/v1/sponsored-videos/next')).json()).toEqual({ video: null });
  });

  it('with the flag on, plays the sponsor first, checks watch time, gives lives only and bills the view', async () => {
    const id = await campaign(ON);
    const userId = await newUser(ON);
    const seed = await startRound(userId);
    const offer = await as(userId, 'POST', `/v1/rounds/${seed}/continue-offer`);
    expect(offer.json()).toMatchObject({ source: 'sponsor', video_ms: 15000, lives: 2 });
    const viewId = offer.json().view_id as string;

    // Asking again returns the same video rather than a second one.
    expect((await as(userId, 'POST', `/v1/rounds/${seed}/continue-offer`)).json().view_id).toBe(viewId);
    expect((await as(userId, 'POST', `/v1/rounds/${seed}/continue`)).json().error).toBe('video_not_verified');

    offsetMs = 15500;
    try {
      const done = await as(userId, 'POST', `/v1/sponsored-videos/${viewId}/complete`);
      expect(done.json()).toEqual({ status: 'completed', rp: 0 });
      expect((await as(userId, 'POST', `/v1/sponsored-videos/${viewId}/complete`)).json().error).toBe('view_used');
      expect((await as(userId, 'POST', `/v1/rounds/${seed}/continue`)).json()).toEqual({ lives_added: 2 });
    } finally {
      offsetMs = 0;
    }
    expect(await viewsUsed(id)).toBe(1);
    expect(await rpRows(userId)).toBe(0);
  });

  it('a view finished too fast is rejected and grants no continue', async () => {
    await campaign(ON);
    const userId = await newUser(ON);
    const seed = await startRound(userId);
    const offer = await as(userId, 'POST', `/v1/rounds/${seed}/continue-offer`);
    expect(offer.json().source).toBe('sponsor');
    const done = await as(userId, 'POST', `/v1/sponsored-videos/${offer.json().view_id}/complete`);
    expect(done.json()).toEqual({ status: 'rejected', reason: 'too_fast' });
    expect((await as(userId, 'POST', `/v1/rounds/${seed}/continue`)).json().error).toBe('video_not_verified');
    // After a rejected sponsor view the player can still get an AdMob video.
    expect((await as(userId, 'POST', `/v1/rounds/${seed}/continue-offer`)).json().source).toBe('admob');
  });

  it('falls back to AdMob when the budget or the player\'s daily cap is used up', async () => {
    await pool.query(`UPDATE sponsor_campaigns SET status = 'ended' WHERE country = $1`, [ON]);
    await campaign(ON, { budget_views: 0 });
    const userId = await newUser(ON);
    expect((await as(userId, 'POST', `/v1/rounds/${await startRound(userId)}/continue-offer`)).json().source).toBe(
      'admob',
    );
    await pool.query(`UPDATE sponsor_campaigns SET status = 'ended' WHERE country = $1`, [ON]);
    await campaign(ON, { daily_cap_per_user: 1 });
    const other = await newUser(ON);
    expect((await as(other, 'POST', `/v1/rounds/${await startRound(other)}/continue-offer`)).json().source).toBe(
      'sponsor',
    );
    expect((await as(other, 'POST', `/v1/rounds/${await startRound(other)}/continue-offer`)).json().source).toBe(
      'admob',
    );
  });

  it('refuses a continue campaign that pays RP', async () => {
    const sponsor = await admin('POST', '/admin/sponsors', { name: 'Brand' });
    const response = await admin('POST', '/admin/sponsor-campaigns', {
      sponsor_id: sponsor.json().id,
      country: ON,
      placement: 'continue',
      video_url: 'https://cdn.example.com/ad.mp4',
      video_ms: 15000,
      rp_per_view: 5,
      price_per_view_kobo: 0,
      daily_cap_per_user: 1,
      budget_views: 1,
      budget_rp: 5,
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('sponsor RP videos (flag on)', () => {
  it('credits pending RP once, within budget, adults only', async () => {
    await pool.query(`UPDATE sponsor_campaigns SET status = 'ended' WHERE country = $1`, [ON]);
    await campaign(ON, { placement: 'rp_offer', rp_per_view: 5, budget_rp: 5, video_ms: 10000 });
    expect((await as(await newUser(ON, NOT_YET_ADULT), 'GET', '/v1/sponsored-videos/next')).json()).toEqual({
      video: null,
    });
    const userId = await newUser(ON);
    const next = await as(userId, 'GET', '/v1/sponsored-videos/next');
    expect(next.json().video).toMatchObject({ rp: 5, video_ms: 10000 });
    offsetMs = 10500;
    try {
      const done = await as(userId, 'POST', `/v1/sponsored-videos/${next.json().video.view_id}/complete`);
      expect(done.json()).toEqual({ status: 'completed', rp: 5 });
    } finally {
      offsetMs = 0;
    }
    expect(await rpRows(userId)).toBe(1);
    // The 5 RP budget is now spent.
    expect((await as(await newUser(ON), 'GET', '/v1/sponsored-videos/next')).json()).toEqual({ video: null });
  });
});

describe('sponsor admin', () => {
  it('needs the admin token, audits changes and reports billable views', async () => {
    expect((await app.inject({ method: 'GET', url: '/admin/sponsor-campaigns' })).statusCode).toBe(401);
    const id = await campaign(ON);
    const audits = await pool.query(`SELECT count(*)::int AS n FROM audit_log WHERE entity_id = $1`, [id]);
    expect(audits.rows[0].n).toBe(2);
    await pool.query('UPDATE sponsor_campaigns SET views_used = 3 WHERE id = $1', [id]);
    const report = await admin('GET', '/admin/sponsor-campaigns');
    const row = report.json().campaigns.find((c: { id: string }) => c.id === id);
    expect(row).toMatchObject({ views_used: 3, billable_kobo: 7500 });
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { parseAdmob } from '../../config.js';
import { ADULT, appPool, insertUser, ownerPool } from '../../test/db.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { AdmobKeyStore, DevSsvSigner, parseSsvQuery, verifySignature } from './ssv.js';

const secret = randomBytes(32);
const up = async () => {};
const GOOGLE_KEY_ID = '3335741209';
const AD_UNIT = 'ca-app-pub-test/rewarded';

function newPrivatePem(): string {
  return generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
}

// Stands in for Google: signs callbacks; its public key is what "Google" publishes.
const google = new DevSsvSigner(GOOGLE_KEY_ID, newPrivatePem());
const googlePem = google.publicKey.export({ type: 'spki', format: 'pem' }).toString();

let pool: pg.Pool;
let owner: pg.Pool;
let app: FastifyInstance;
let fetches = 0;
let nowMs = Date.parse('2026-11-10T09:00:00Z');

function build(options: { keysFail?: boolean; dev?: DevSsvSigner } = {}) {
  const keyStore = new AdmobKeyStore(async () => {
    fetches += 1;
    if (options.keysFail) throw new Error('network down');
    return [{ keyId: GOOGLE_KEY_ID, pem: googlePem }];
  });
  return buildApp({
    checks: { postgres: up, redis: up },
    ads: {
      pool,
      jwtSecret: secret,
      ssv: { keyStore, adUnits: new Set([AD_UNIT]) },
      devSigner: options.dev,
      now: () => nowMs,
    },
  });
}

beforeAll(async () => {
  pool = appPool();
  owner = ownerPool();
  app = build();
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, { country: 'QA', config: nigeria, actor: 'test' });
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await owner.end();
});

beforeEach(() => {
  nowMs += 3600000;
});

const newUser = async () => {
  const userId = await insertUser(pool, ADULT);
  await pool.query(`UPDATE users SET country = 'QA' WHERE id = $1`, [userId]);
  return userId;
};

const bearer = async (userId: string) => ({
  authorization: `Bearer ${await new SignJWT({ sid: randomUUID() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setExpirationTime('5m')
    .sign(secret)}`,
});

async function askToken(userId: string, reward = 'plus_seconds', target = app) {
  return target.inject({
    method: 'POST',
    url: '/v1/ads/reward-token',
    headers: await bearer(userId),
    payload: { reward },
  });
}

async function tokenFor(userId: string, reward = 'plus_seconds'): Promise<string> {
  const response = await askToken(userId, reward);
  expect(response.statusCode).toBe(200);
  return response.json().token as string;
}

function callbackQuery(
  userId: string,
  token: string,
  overrides: Record<string, string> = {},
  signer = google,
): string {
  return signer.signedQuery({
    ad_network: '5450213213286189855',
    ad_unit: AD_UNIT,
    custom_data: token,
    reward_amount: '1',
    reward_item: 'boost',
    timestamp: String(nowMs),
    transaction_id: randomUUID(),
    user_id: userId,
    ...overrides,
  });
}

const callback = (query: string, target = app) =>
  target.inject({ method: 'GET', url: `/v1/callbacks/ads/admob?${query}` });

async function boostCount(userId: string): Promise<number> {
  const result = await pool.query('SELECT count(*)::int AS n FROM boosts WHERE user_id = $1', [userId]);
  return result.rows[0].n;
}

// Other test files write callback_log at the same time, so each test only
// looks at rows whose query carries its own marker (usually the user id).
async function logRows(marker: string): Promise<number> {
  const result = await pool.query(
    `SELECT count(*)::int AS n FROM callback_log WHERE position($1 in query) > 0`,
    [marker],
  );
  return result.rows[0].n;
}

async function lastLog(marker: string) {
  const result = await pool.query(
    `SELECT outcome, reason FROM callback_log WHERE position($1 in query) > 0
     ORDER BY received_at DESC, id DESC LIMIT 1`,
    [marker],
  );
  return result.rows[0];
}

describe('AdMob signature format', () => {
  it('signs the query up to &signature= and verifies it', () => {
    const query = callbackQuery('u1', 'tok');
    const { message, params } = parseSsvQuery(query);
    expect(message).toBe(query.slice(0, query.indexOf('&signature=')));
    expect(params.keyId).toBe(GOOGLE_KEY_ID);
    expect(verifySignature(message!, params.signature!, google.publicKey)).toBe(true);
    expect(verifySignature(`${message}x`, params.signature!, google.publicKey)).toBe(false);
  });

  it('refetches once for an unknown key, then not again for a minute', async () => {
    let calls = 0;
    const store = new AdmobKeyStore(async () => {
      calls += 1;
      return [{ keyId: GOOGLE_KEY_ID, pem: googlePem }];
    });
    expect(await store.get(GOOGLE_KEY_ID, 1000)).not.toBeNull();
    expect(await store.get('999', 2000)).toBeNull();
    expect(await store.get('998', 3000)).toBeNull();
    expect(calls).toBe(1);
    expect(await store.get('997', 70000)).toBeNull();
    expect(calls).toBe(2);
  });
});

describe('reward tokens', () => {
  it('a verified callback grants exactly one boost and logs it', async () => {
    const userId = await newUser();
    const token = await tokenFor(userId);
    const before = await logRows(userId);
    const response = await callback(callbackQuery(userId, token));
    expect(response.statusCode).toBe(200);
    expect(response.json().outcome).toBe('accepted');
    expect(await boostCount(userId)).toBe(1);
    expect(await logRows(userId)).toBe(before + 1);
    const status = await app.inject({
      method: 'GET',
      url: `/v1/ads/reward-token/${token}`,
      headers: await bearer(userId),
    });
    expect(status.json()).toMatchObject({ status: 'verified', reward: 'plus_seconds' });
    expect(status.json().boost_id).toBeTruthy();
  });

  it('a replayed callback grants nothing more', async () => {
    const userId = await newUser();
    const query = callbackQuery(userId, await tokenFor(userId));
    await callback(query);
    const replay = await callback(query);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().outcome).toBe('duplicate');
    expect(await boostCount(userId)).toBe(1);
    expect(await lastLog(userId)).toMatchObject({ outcome: 'duplicate', reason: 'replayed_transaction' });
  });

  it('a used token with a new transaction id is refused', async () => {
    const userId = await newUser();
    const token = await tokenFor(userId);
    await callback(callbackQuery(userId, token));
    const again = await callback(callbackQuery(userId, token));
    expect(again.json().outcome).toBe('rejected');
    expect(await lastLog(userId)).toMatchObject({ reason: 'token_used' });
    expect(await boostCount(userId)).toBe(1);
  });

  it('a bad signature grants nothing', async () => {
    const userId = await newUser();
    const token = await tokenFor(userId);
    const forged = callbackQuery(userId, token, {}, new DevSsvSigner(GOOGLE_KEY_ID, newPrivatePem()));
    expect((await callback(forged)).json().outcome).toBe('rejected');
    expect(await lastLog(userId)).toMatchObject({ outcome: 'rejected', reason: 'bad_signature' });
    const tampered = callbackQuery(userId, token).replace('reward_amount=1', 'reward_amount=9');
    expect((await callback(tampered)).json().outcome).toBe('rejected');
    expect(await boostCount(userId)).toBe(0);
  });

  it('an unknown key or a missing signature grants nothing', async () => {
    const userId = await newUser();
    const token = await tokenFor(userId);
    const otherKey = callbackQuery(userId, token, {}, new DevSsvSigner('42', newPrivatePem()));
    await callback(otherKey);
    expect(await lastLog(userId)).toMatchObject({ reason: 'unknown_key' });
    await callback(`custom_data=${token}&user_id=${userId}`);
    expect(await lastLog(userId)).toMatchObject({ reason: 'missing_signature' });
    expect(await boostCount(userId)).toBe(0);
  });

  it('an unknown token, or someone else\'s, grants nothing', async () => {
    const userId = await newUser();
    const other = await newUser();
    await callback(callbackQuery(userId, 'no-such-token'));
    expect(await lastLog(userId)).toMatchObject({ reason: 'unknown_token' });
    await callback(callbackQuery(other, await tokenFor(userId)));
    expect(await lastLog(other)).toMatchObject({ reason: 'user_mismatch' });
    expect(await boostCount(userId)).toBe(0);
    expect(await boostCount(other)).toBe(0);
  });

  it('a stale timestamp, an expired token or a wrong ad unit grants nothing', async () => {
    const userId = await newUser();
    await callback(callbackQuery(userId, await tokenFor(userId), { timestamp: String(nowMs - 2 * 3600000) }));
    expect(await lastLog(userId)).toMatchObject({ reason: 'stale_timestamp' });
    await callback(callbackQuery(userId, await tokenFor(userId), { ad_unit: 'someone-elses-unit' }));
    expect(await lastLog(userId)).toMatchObject({ reason: 'wrong_ad_unit' });
    const token = await tokenFor(userId);
    nowMs += 61 * 60000;
    await callback(callbackQuery(userId, token));
    expect(await lastLog(userId)).toMatchObject({ reason: 'expired' });
    expect(await boostCount(userId)).toBe(0);
    const row = await pool.query('SELECT status FROM ad_views WHERE token = $1', [token]);
    expect(row.rows[0].status).toBe('rejected');
  });

  it('AdMob\'s verify-URL ping is logged and answered 200', async () => {
    const marker = randomUUID();
    const query = google.signedQuery({ ad_network: marker, ad_unit: AD_UNIT, timestamp: String(nowMs) });
    const response = await callback(query);
    expect(response.statusCode).toBe(200);
    expect(await lastLog(marker)).toMatchObject({ outcome: 'ping' });
  });

  it('answers 503 and logs an error when Google\'s keys cannot be fetched', async () => {
    const broken = build({ keysFail: true });
    const userId = await newUser();
    const response = await callback(callbackQuery(userId, await tokenFor(userId)), broken);
    expect(response.statusCode).toBe(503);
    expect(await lastLog(userId)).toMatchObject({ outcome: 'error', reason: 'keys_unavailable' });
    await broken.close();
  });

  it('every callback writes exactly one log row', async () => {
    const userId = await newUser();
    const before = await logRows(userId);
    const query = callbackQuery(userId, await tokenFor(userId));
    await callback(query);
    await callback(query);
    await callback(`garbage=${userId}`);
    await callback(callbackQuery(userId, 'nope'));
    expect(await logRows(userId)).toBe(before + 4);
  });
});

describe('caps', () => {
  async function addVerifiedViews(userId: string, count: number) {
    for (let i = 0; i < count; i += 1) {
      await pool.query(
        `INSERT INTO ad_views (user_id, token, network, reward_type, reward_id, status, local_day,
                               expires_at, verified_at)
         VALUES ($1, $2, 'admob', 'boost', 'hint', 'verified',
                 (to_timestamp($3 / 1000.0) AT TIME ZONE 'Africa/Lagos')::date,
                 to_timestamp($3 / 1000.0), to_timestamp($3 / 1000.0))`,
        [userId, randomUUID(), nowMs],
      );
    }
  }

  it('refuses a token once 10 videos were watched today', async () => {
    const userId = await newUser();
    await addVerifiedViews(userId, 10);
    const response = await askToken(userId);
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('daily_limit');
  });

  it('checks the cap again when the callback arrives', async () => {
    const userId = await newUser();
    await addVerifiedViews(userId, 9);
    const token = await tokenFor(userId);
    await addVerifiedViews(userId, 1); // another video verified in between
    await callback(callbackQuery(userId, token));
    expect(await lastLog(userId)).toMatchObject({ outcome: 'rejected', reason: 'daily_limit' });
    expect(await boostCount(userId)).toBe(0);
  });

  it('limits unused boosts per type and open offers', async () => {
    const userId = await newUser();
    for (let i = 0; i < 3; i += 1) await callback(callbackQuery(userId, await tokenFor(userId)));
    expect(await boostCount(userId)).toBe(3);
    expect((await askToken(userId)).json().error).toBe('inventory_full');
  });

  it('asking again for the same boost reuses the open offer', async () => {
    const userId = await newUser();
    const first = await tokenFor(userId, 'hint');
    expect(await tokenFor(userId, 'hint')).toBe(first);
    const rows = await pool.query('SELECT count(*)::int AS n FROM ad_views WHERE user_id = $1', [userId]);
    expect(rows.rows[0].n).toBe(1);
  });

  it('limits open offers across different boosts', async () => {
    const userId = await newUser();
    const day = (offset: number) => new Date(nowMs + offset * 86400000).toISOString().slice(0, 10);
    await pool.query(
      `INSERT INTO streaks (user_id, current, longest, last_played_date) VALUES ($1, 5, 5, $2)`,
      [userId, day(-2)],
    );
    await tokenFor(userId, 'hint');
    await tokenFor(userId, 'plus_seconds');
    expect((await askToken(userId, 'streak_save')).json().error).toBe('too_many_open_offers');
  });

  it('lists boosts and videos left', async () => {
    const userId = await newUser();
    await callback(callbackQuery(userId, await tokenFor(userId, 'hint')));
    const response = await app.inject({ method: 'GET', url: '/v1/boosts', headers: await bearer(userId) });
    expect(response.json()).toMatchObject({
      boosts: { plus_seconds: 0, hint: 1, streak_save: 0 },
      videos_left: 9,
      streak_save_offer: false,
      streak_to_save: 0,
    });
  });
});

describe('streak save offers', () => {
  const day = (offset: number) => new Date(nowMs + offset * 86400000).toISOString().slice(0, 10);

  it('needs exactly one missed day and a streak of 2 or more', async () => {
    const userId = await newUser();
    expect((await askToken(userId, 'streak_save')).json().error).toBe('no_streak_to_save');
    await pool.query(
      `INSERT INTO streaks (user_id, current, longest, last_played_date) VALUES ($1, 5, 5, $2)`,
      [userId, day(-2)],
    );
    expect((await askToken(userId, 'streak_save')).statusCode).toBe(200);
    await pool.query(`UPDATE streaks SET last_played_date = $2 WHERE user_id = $1`, [userId, day(-3)]);
    expect((await askToken(userId, 'streak_save')).json().error).toBe('no_streak_to_save');
  });
});

describe('callback_log is append-only', () => {
  it('rejects updates and deletes, even from the owner', async () => {
    await callback('ping=1');
    await expect(owner.query(`UPDATE callback_log SET reason = 'x'`)).rejects.toThrow(/append-only/);
    await expect(owner.query('DELETE FROM callback_log')).rejects.toThrow(/append-only/);
    await expect(pool.query('DELETE FROM callback_log')).rejects.toThrow();
  });
});

describe('simulated callbacks (development only)', () => {
  it('exist only when a development key is set, and use the same checks', async () => {
    const userId = await newUser();
    const token = await tokenFor(userId);
    const absent = await app.inject({
      method: 'POST',
      url: '/dev/ads/simulate-ssv',
      headers: await bearer(userId),
      payload: { token },
    });
    expect(absent.statusCode).toBe(404);

    const dev = new DevSsvSigner('dev-1', newPrivatePem());
    const keyStore = new AdmobKeyStore(async () => [], new Map([[dev.keyId, dev.publicKey]]));
    const devApp = buildApp({
      checks: { postgres: up, redis: up },
      ads: { pool, jwtSecret: secret, ssv: { keyStore, adUnits: null }, devSigner: dev, now: () => nowMs },
    });
    const simulated = await devApp.inject({
      method: 'POST',
      url: '/dev/ads/simulate-ssv',
      headers: await bearer(userId),
      payload: { token },
    });
    expect(simulated.json()).toMatchObject({ outcome: 'accepted' });
    expect(await boostCount(userId)).toBe(1);
    await devApp.close();
  });

  it('refuses a development key, or missing ad units, in production', () => {
    const devKey = Buffer.from(newPrivatePem()).toString('base64');
    expect(parseAdmob({ ADMOB_SSV_DEV_KEY: devKey }, 'development').admobSsvDevKey?.keyId).toBe('dev-1');
    expect(() => parseAdmob({ ADMOB_SSV_DEV_KEY: devKey, ADMOB_AD_UNIT_IDS: AD_UNIT }, 'production')).toThrow(
      /development only/,
    );
    expect(() => parseAdmob({}, 'production')).toThrow(/ADMOB_AD_UNIT_IDS/);
    expect(parseAdmob({ ADMOB_AD_UNIT_IDS: `${AD_UNIT}, other` }, 'production').admobAdUnitIds).toEqual([
      AD_UNIT,
      'other',
    ]);
  });
});

describe('Sample cheat: replayed and burst ad callbacks (M6 done-when)', () => {
  it('a replayed callback grants nothing; a burst of rewards is flagged for review while the rewards stand', async () => {
    const userId = await insertUser(pool, ADULT);
    const first = callbackQuery(userId, await tokenFor(userId));
    expect((await callback(first)).statusCode).toBe(200);
    await callback(first);
    expect(await boostCount(userId)).toBe(1); // the replay granted nothing
    // A second reward 2 seconds later: faster than any video can play.
    nowMs += 2000;
    expect((await callback(callbackQuery(userId, await tokenFor(userId, 'hint')))).statusCode).toBe(200);
    expect(await boostCount(userId)).toBe(2);
    const flags = await pool.query<{ signal: string; reasons: string[] }>(`SELECT signal, reasons FROM risk_flags WHERE user_id = $1`, [userId]);
    expect(flags.rows.map((f) => f.signal)).toEqual(['ad_reward_burst']);
    expect(flags.rows[0]!.reasons[0]).toMatch(/^Two rewards 2 seconds apart, faster than a video plays\./);
    const user = await pool.query('SELECT status, risk_state FROM users WHERE id = $1', [userId]);
    expect(user.rows[0]).toEqual({ status: 'active', risk_state: 'ok' }); // 30 alone doesn't hold
  });
});

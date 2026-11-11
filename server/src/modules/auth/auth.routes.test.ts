import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { Redis } from 'ioredis';
import { SignJWT } from 'jose';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import type { SmsProvider } from '../../providers/sms/sms.provider.js';
import { appPool } from '../../test/db.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { credit } from '../ledger/ledger.service.js';
import { keyedHash } from './phone.js';

const secrets = {
  jwtSecret: randomBytes(32),
  phoneEncryptionKey: randomBytes(32),
  phoneHashKey: randomBytes(32),
};
const up = async () => {};

let pool: pg.Pool;
let redis: Redis;
let app: FastifyInstance;
let sentCodes: Map<string, string>;
let smsBehaviour: 'ok' | 'fail' | 'hang';

const sms: SmsProvider = {
  sendOtp(phone, code) {
    if (smsBehaviour === 'fail') return Promise.reject(new Error('provider down'));
    if (smsBehaviour === 'hang') return new Promise(() => {});
    sentCodes.set(phone, code);
    return Promise.resolve();
  },
};

beforeAll(() => {
  pool = appPool();
  redis = new Redis(process.env.REDIS_URL!);
  app = buildApp({
    checks: { postgres: up, redis: up },
    auth: { pool, redis, sms, secrets, smsTimeoutMs: 50 },
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
  redis.disconnect();
});

beforeEach(() => {
  sentCodes = new Map();
  smsBehaviour = 'ok';
});

const newPhone = () => `+23480${String(randomInt(0, 1e8)).padStart(8, '0')}`;
const newDevice = () => randomUUID();
const randomIp = () => `10.${randomInt(0, 255)}.${randomInt(0, 255)}.${randomInt(1, 255)}`;

function post(url: string, payload: object, token?: string, remoteAddress = randomIp()) {
  return app.inject({
    method: 'POST',
    url,
    payload,
    remoteAddress,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

const requestCode = (phone: string, ip?: string) =>
  post('/v1/auth/otp/request', { phone }, undefined, ip);
const verify = (phone: string, code: string, deviceId: string) =>
  post('/v1/auth/otp/verify', { phone, code, device_id: deviceId });

function wrongCodeFor(code: string): string {
  return code === '000000' ? '000001' : '000000';
}

async function signUp(phone = newPhone(), deviceId = newDevice()) {
  await requestCode(phone);
  const response = await verify(phone, sentCodes.get(phone)!, deviceId);
  expect(response.statusCode).toBe(200);
  await clearCooldown(phone);
  return { phone, deviceId, ...response.json() };
}

async function clearCooldown(phone: string): Promise<void> {
  await redis.del(`otp:cooldown:${keyedHash(secrets.phoneHashKey, 'otp-key', phone)}`);
}

const refresh = (token: string) => post('/v1/auth/refresh', { refresh_token: token });
const setAge = (token: string, year: number, month = 1) =>
  post('/v1/profile/age', { birth_year: year, birth_month: month }, token);

async function flags(userId: string): Promise<string[]> {
  const result = await pool.query<{ signal: string }>(
    'SELECT signal FROM risk_flags WHERE user_id = $1',
    [userId],
  );
  return result.rows.map((row) => row.signal);
}

describe('requesting a code', () => {
  it('sends a 6-digit code', async () => {
    const phone = newPhone();
    expect((await requestCode(phone)).statusCode).toBe(202);
    expect(sentCodes.get(phone)).toMatch(/^\d{6}$/);
  });

  it('rejects a number that is not Nigerian', async () => {
    const response = await requestCode('+14155550100');
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('invalid_phone');
  });

  it('enforces the resend cooldown', async () => {
    const phone = newPhone();
    await requestCode(phone);
    const second = await requestCode(phone);
    expect(second.statusCode).toBe(429);
    expect(second.json().error).toBe('otp_cooldown');
    expect(second.json().retry_after).toBeGreaterThan(0);
  });

  it('limits requests per phone', async () => {
    const phone = newPhone();
    for (let i = 0; i < 5; i += 1) {
      expect((await requestCode(phone)).statusCode).toBe(202);
      await clearCooldown(phone);
    }
    expect((await requestCode(phone)).json().error).toBe('rate_limited');
  });

  it('limits requests per IP address', async () => {
    const ip = randomIp();
    for (let i = 0; i < 20; i += 1) {
      expect((await requestCode(newPhone(), ip)).statusCode).toBe(202);
    }
    expect((await requestCode(newPhone(), ip)).json().error).toBe('rate_limited');
  });

  it.each(['fail', 'hang'] as const)(
    'reports SMS trouble (%s), then allows an immediate retry',
    async (behaviour) => {
      const phone = newPhone();
      smsBehaviour = behaviour;
      const failed = await requestCode(phone);
      expect(failed.statusCode).toBe(503);
      expect(failed.json().error).toBe('sms_unavailable');

      smsBehaviour = 'ok';
      expect((await requestCode(phone)).statusCode).toBe(202);
    },
  );
});

describe('verifying a code', () => {
  it('signs up a new player and stores the phone only in protected form', async () => {
    const { user, access_token, refresh_token, phone } = await signUp();
    expect(user).toMatchObject({ age_set: false, is_adult: false, wallet_frozen: false });
    expect(access_token).toBeTruthy();
    expect(refresh_token).toBeTruthy();

    const row = await pool.query<{ phone_encrypted: string; phone_hash: string }>(
      'SELECT phone_encrypted, phone_hash FROM users WHERE id = $1',
      [user.id],
    );
    expect(JSON.stringify(row.rows[0])).not.toContain(phone.slice(4));
    // Only the last 4 digits are kept readable, for staff search (migration 0009).
    const last4 = await pool.query('SELECT phone_last4 FROM users WHERE id = $1', [user.id]);
    expect(last4.rows[0].phone_last4).toBe(phone.slice(-4));
  });

  it('returns the same account for the same number', async () => {
    const first = await signUp();
    const second = await signUp(first.phone, first.deviceId);
    expect(second.user.id).toBe(first.user.id);
  });

  it('rejects a wrong code', async () => {
    const phone = newPhone();
    await requestCode(phone);
    const response = await verify(phone, wrongCodeFor(sentCodes.get(phone)!), newDevice());
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe('otp_wrong');
  });

  it('rejects a replayed code', async () => {
    const phone = newPhone();
    await requestCode(phone);
    const code = sentCodes.get(phone)!;
    expect((await verify(phone, code, newDevice())).statusCode).toBe(200);
    expect((await verify(phone, code, newDevice())).json().error).toBe('otp_expired');
  });

  it('accepts a correct code only once under concurrent requests', async () => {
    const phone = newPhone();
    await requestCode(phone);
    const code = sentCodes.get(phone)!;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => verify(phone, code, newDevice())),
    );
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(1);
  });

  it('reports an expired code', async () => {
    const phone = newPhone();
    await requestCode(phone);
    const code = sentCodes.get(phone)!;
    await redis.del(`otp:code:${keyedHash(secrets.phoneHashKey, 'otp-key', phone)}`);
    expect((await verify(phone, code, newDevice())).json().error).toBe('otp_expired');
  });

  it('locks the code after too many wrong attempts, even for the right code', async () => {
    const phone = newPhone();
    await requestCode(phone);
    const code = sentCodes.get(phone)!;
    for (let i = 0; i < 5; i += 1) {
      await verify(phone, wrongCodeFor(code), newDevice());
    }
    expect((await verify(phone, code, newDevice())).json().error).toBe('otp_too_many');
    expect((await verify(phone, code, newDevice())).json().error).toBe('otp_expired');
  });

  it('refuses a banned player', async () => {
    const { user, phone } = await signUp();
    await pool.query(`UPDATE users SET status = 'banned' WHERE id = $1`, [user.id]);
    await requestCode(phone);
    const response = await verify(phone, sentCodes.get(phone)!, newDevice());
    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('banned');
  });
});

describe('devices and recycled numbers', () => {
  async function makeInactive(userId: string, days: number): Promise<void> {
    await pool.query(
      `UPDATE devices SET last_seen = now() - make_interval(days => $2) WHERE user_id = $1`,
      [userId, days],
    );
  }

  it('flags a second account on the same device but still lets it sign up', async () => {
    const first = await signUp();
    const second = await signUp(newPhone(), first.deviceId);
    expect(await flags(second.user.id)).toEqual(['multiple_accounts_on_device']);
    expect(await flags(first.user.id)).toEqual([]);
  });

  it('freezes the wallet after 90+ inactive days on a new device', async () => {
    const first = await signUp();
    await makeInactive(first.user.id, 91);
    const second = await signUp(first.phone, newDevice());
    expect(second.user.wallet_frozen).toBe(true);
    expect(await flags(first.user.id)).toEqual(['phone_reverified_after_inactivity']);
  });

  it('does not freeze after only 89 inactive days', async () => {
    const first = await signUp();
    await makeInactive(first.user.id, 89);
    expect((await signUp(first.phone, newDevice())).user.wallet_frozen).toBe(false);
  });

  it('does not freeze when the same device returns after 90+ days', async () => {
    const first = await signUp();
    await makeInactive(first.user.id, 120);
    expect((await signUp(first.phone, first.deviceId)).user.wallet_frozen).toBe(false);
  });
});

describe('fair-play checks at sign-in (M6)', () => {
  it('4 accounts signing up on one device are all flagged as a device farm; sign-in still works', async () => {
    const device = newDevice();
    const users = [];
    for (let i = 0; i < 4; i += 1) users.push((await signUp(newPhone(), device)).user.id as string);
    for (const id of users) expect(await flags(id)).toContain('device_farm');
  });

  it('records the address only as keyed hashes', async () => {
    const ip = '102.89.7.44';
    const phone = newPhone();
    await requestCode(phone, ip);
    const verified = await post('/v1/auth/otp/verify', { phone, code: sentCodes.get(phone)!, device_id: newDevice() }, undefined, ip);
    const rows = await pool.query('SELECT event, ip_hash, net_hash FROM network_seen WHERE user_id = $1', [verified.json().user.id]);
    expect(rows.rows).toEqual([{ event: 'sign_up', ip_hash: expect.any(String), net_hash: expect.any(String) }]);
    expect(JSON.stringify(rows.rows)).not.toContain('102.89');
  });
});

describe('device integrity (M6, Play Integrity behind our interface)', () => {
  it('with no Google library yet, every device is "not available", which raises nothing', async () => {
    const { user } = await signUp();
    const device = await pool.query('SELECT integrity_verdict FROM devices WHERE user_id = $1', [user.id]);
    expect(device.rows[0].integrity_verdict).toBe('not_available');
    expect(await flags(user.id)).toEqual([]);
  });
});

describe('Sample cheats at sign-up (M6 done-when)', () => {
  const stateOf = async (id: string) => (await pool.query('SELECT risk_state FROM users WHERE id = $1', [id])).rows[0].risk_state as string;

  it('Sample cheat: a device farm (10 accounts on one phone): all flagged and held for review, nobody banned', async () => {
    const device = newDevice();
    const users: string[] = [];
    for (let i = 0; i < 10; i += 1) users.push((await signUp(newPhone(), device)).user.id as string);
    for (const id of users) {
      expect(await flags(id)).toContain('device_farm');
      expect(await stateOf(id)).toBe('hold');
    }
    const banned = await pool.query(`SELECT count(*)::int AS n FROM users WHERE id = ANY($1) AND status <> 'active'`, [users]);
    expect(banned.rows[0].n).toBe(0);
  });

  it('Sample cheat: a sign-up burst from one address only adds weak network flags and holds nobody (carrier NAT)', async () => {
    const ip = `105.113.${Math.floor(Math.random() * 250)}.20`;
    const users: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const phone = newPhone();
      await requestCode(phone, ip);
      const verified = await post('/v1/auth/otp/verify', { phone, code: sentCodes.get(phone)!, device_id: newDevice() }, undefined, ip);
      users.push(verified.json().user.id as string);
      await clearCooldown(phone);
    }
    const signals = await pool.query<{ signal: string }>(`SELECT DISTINCT signal FROM risk_flags WHERE user_id = ANY($1)`, [users]);
    expect(signals.rows.map((r) => r.signal)).toEqual(['network_signup_burst']);
    for (const id of users) expect(await stateOf(id)).toBe('ok');
  });
});

describe('refreshing a session', () => {
  it('rotates the token and returns the player state', async () => {
    const { refresh_token, user } = await signUp();
    const response = await refresh(refresh_token);
    expect(response.statusCode).toBe(200);
    const next = response.json();
    expect(next.refresh_token).not.toBe(refresh_token);
    expect(next.user.id).toBe(user.id);
  });

  it('treats a quick retry of the last token as a lost response', async () => {
    const { refresh_token } = await signUp();
    await refresh(refresh_token);
    expect((await refresh(refresh_token)).statusCode).toBe(200);
  });

  it('ends the session when an old token is reused after the grace period', async () => {
    const { refresh_token, user } = await signUp();
    const next = (await refresh(refresh_token)).json();
    await pool.query(
      `UPDATE sessions SET rotated_at = now() - interval '1 minute' WHERE user_id = $1`,
      [user.id],
    );
    expect((await refresh(refresh_token)).statusCode).toBe(401);
    expect((await refresh(next.refresh_token)).statusCode).toBe(401);
  });

  it('sign out ends the session, and repeating it is harmless', async () => {
    const { refresh_token } = await signUp();
    expect((await post('/v1/auth/logout', { refresh_token })).statusCode).toBe(204);
    expect((await post('/v1/auth/logout', { refresh_token })).statusCode).toBe(204);
    expect((await refresh(refresh_token)).statusCode).toBe(401);
  });

  it('rejects an unknown token', async () => {
    expect((await refresh('not-a-real-token')).statusCode).toBe(401);
  });

  it('rejects an expired session', async () => {
    const { refresh_token, user } = await signUp();
    await pool.query(
      `UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = $1`,
      [user.id],
    );
    expect((await refresh(refresh_token)).statusCode).toBe(401);
  });

  it('ends a banned player session', async () => {
    const { refresh_token, user } = await signUp();
    await pool.query(`UPDATE users SET status = 'banned' WHERE id = $1`, [user.id]);
    expect((await refresh(refresh_token)).statusCode).toBe(403);
  });

  it('updates the device last_seen', async () => {
    const { refresh_token, user } = await signUp();
    await pool.query(
      `UPDATE devices SET last_seen = now() - interval '5 days' WHERE user_id = $1`,
      [user.id],
    );
    await refresh(refresh_token);
    const row = await pool.query<{ recent: boolean }>(
      `SELECT last_seen > now() - interval '1 minute' AS recent FROM devices WHERE user_id = $1`,
      [user.id],
    );
    expect(row.rows[0]!.recent).toBe(true);
  });
});

describe('age gate', () => {
  const thisYear = new Date().getUTCFullYear();
  const policy = { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' };

  const rpFor = (userId: string) =>
    credit(pool, {
      userId,
      currency: 'RP',
      amount: 10,
      reason: 'round',
      refType: 'round',
      refId: randomUUID(),
      policy,
    });

  it('marks an adult, who can then earn RP', async () => {
    const { access_token, user } = await signUp();
    const response = await setAge(access_token, thisYear - 30);
    expect(response.json()).toMatchObject({ age_set: true, is_adult: true });
    expect(await rpFor(user.id)).toMatchObject({ outcome: 'credited' });
  });

  /** A country with the age gate off (min_age null): the XP-only under-18 path. */
  async function withoutAgeGate(userId: string) {
    const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
    await publishConfig(pool, { country: 'YO', config: { ...nigeria, min_age: null }, actor: 'test' });
    await pool.query('UPDATE users SET country = $1 WHERE id = $2', ['YO', userId]);
  }

  it('Nigeria is adults only (18+): a 17-year-old is refused and the new account is anonymised', async () => {
    const { access_token, user } = await signUp();
    const response = await setAge(access_token, thisYear - 17);
    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('below_min_age');
    const row = await pool.query(
      'SELECT status, phone_encrypted, phone_hash, phone_last4, birth_year, adult_from FROM users WHERE id = $1',
      [user.id],
    );
    expect(row.rows[0]).toEqual({ status: 'deleted', phone_encrypted: null, phone_hash: null, phone_last4: null, birth_year: null, adult_from: null });
    const live = await pool.query('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [user.id]);
    expect(live.rows[0].n).toBe(0);
    const audit = await pool.query(`SELECT after FROM audit_log WHERE entity_id = $1 AND action = 'below_min_age'`, [user.id]);
    expect(audit.rows).toEqual([{ after: { min_age: 18 } }]);
    // The same session can't be used again.
    expect((await setAge(access_token, thisYear - 30)).statusCode).toBe(401);
  });

  it('with the age gate off, an under-18 stays on XP only: no RP row can be written', async () => {
    const { access_token, user } = await signUp();
    await withoutAgeGate(user.id);
    const response = await setAge(access_token, thisYear - 15);
    expect(response.json()).toMatchObject({ age_set: true, is_adult: false });
    await expect(rpFor(user.id)).rejects.toThrow('non-adult');
  });

  it('can be set only once', async () => {
    const { access_token } = await signUp();
    await setAge(access_token, thisYear - 30);
    const second = await setAge(access_token, thisYear - 40);
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toBe('age_already_set');
  });

  it('needs a valid session', async () => {
    expect((await setAge('garbage', thisYear - 30)).statusCode).toBe(401);
  });

  it.each([
    ['a future year', thisYear + 1, 1],
    ['a month out of range', thisYear - 30, 13],
  ])('rejects %s', async (_label, year, month) => {
    const { access_token } = await signUp();
    expect((await setAge(access_token, year, month)).statusCode).toBe(400);
  });

  it('stops a player below the minimum age and stores nothing', async () => {
    const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
    const country = `Y${String.fromCharCode(65 + randomInt(0, 26))}`;
    await publishConfig(pool, { country, config: { ...nigeria, min_age: 13 }, actor: 'test' });

    const { access_token, user } = await signUp();
    await pool.query('UPDATE users SET country = $1 WHERE id = $2', [country, user.id]);
    const response = await setAge(access_token, thisYear - 10);
    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('below_min_age');

    const row = await pool.query('SELECT birth_year, adult_from FROM users WHERE id = $1', [
      user.id,
    ]);
    expect(row.rows[0]).toEqual({ birth_year: null, adult_from: null });
  });
});

describe('consents', () => {
  it('records acceptance, and a repeat is harmless', async () => {
    const { access_token, user } = await signUp();
    const payload = { consents: [{ document: 'terms', version: 'v1' }] };
    expect((await post('/v1/consents', payload, access_token)).statusCode).toBe(204);
    expect((await post('/v1/consents', payload, access_token)).statusCode).toBe(204);
    const rows = await pool.query('SELECT 1 FROM user_consents WHERE user_id = $1', [user.id]);
    expect(rows.rowCount).toBe(1);
  });

  it('rejects an unknown document', async () => {
    const { access_token } = await signUp();
    const payload = { consents: [{ document: 'other', version: 'v1' }] };
    expect((await post('/v1/consents', payload, access_token)).statusCode).toBe(400);
  });

  it('needs a valid session', async () => {
    const payload = { consents: [{ document: 'terms', version: 'v1' }] };
    expect((await post('/v1/consents', payload)).statusCode).toBe(401);
  });
});

describe('every request checks its session (decision S19)', () => {
  // The same routes, built the way the real server builds them: with the session pool.
  let strict: FastifyInstance;
  beforeAll(() => {
    strict = buildApp({ checks: { postgres: up, redis: up }, sessionPool: pool, auth: { pool, redis, sms, secrets, smsTimeoutMs: 50 } });
  });
  afterAll(async () => {
    await strict.close();
  });
  const ageWith = (token: string, year: number) =>
    strict.inject({ method: 'POST', url: '/v1/profile/age', payload: { birth_year: year, birth_month: 1 }, headers: { authorization: `Bearer ${token}` } });
  const thisYear = new Date().getUTCFullYear();

  it('a live session works', async () => {
    const { access_token } = await signUp();
    expect((await ageWith(access_token, thisYear - 30)).statusCode).toBe(200);
  });

  it('after sign-out, the same access token stops working at once (not after 15 minutes)', async () => {
    const { access_token, refresh_token } = await signUp();
    expect((await post('/v1/auth/logout', { refresh_token })).statusCode).toBe(204);
    expect((await ageWith(access_token, thisYear - 30)).statusCode).toBe(401);
  });

  it('an expired session, a deleted account or a session that never existed is refused', async () => {
    const expired = await signUp();
    await pool.query(`UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [expired.user.id]);
    expect((await ageWith(expired.access_token, thisYear - 30)).statusCode).toBe(401);

    const deleted = await signUp();
    await pool.query(`UPDATE users SET status = 'deleted' WHERE id = $1`, [deleted.user.id]);
    expect((await ageWith(deleted.access_token, thisYear - 30)).statusCode).toBe(401);

    const forged = await new SignJWT({ sid: randomUUID() })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(expired.user.id)
      .setExpirationTime('5m')
      .sign(secrets.jwtSecret);
    expect((await ageWith(forged, thisYear - 30)).statusCode).toBe(401);
  });
});

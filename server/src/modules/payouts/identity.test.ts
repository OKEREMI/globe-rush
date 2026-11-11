import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, NOT_YET_ADULT, appPool, insertUser } from '../../test/db.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { MemoryLimiter } from '../risk/rate-limit.js';
import { MockPayoutProvider } from '../../providers/payout/mock.provider.js';
import type { IdentityCheckInput, IdentityCheckResult, IdentityProvider } from '../../providers/identity/identity.provider.js';
import type { PayoutDeps } from './withdrawals.service.js';
import { encryptPhone } from '../auth/phone.js';
import { credit } from '../ledger/ledger.service.js';

// Verify identity (M7b step 3, screen 18). Country code QY is used only here.
const COUNTRY = 'QY';
const secret = randomBytes(32);
const up = async () => {};
let pool: pg.Pool;
const apps: FastifyInstance[] = [];

/** A provider that answers what the test says, and remembers what it was asked. */
class FakeIdentity implements IdentityProvider {
  readonly name = 'fake';
  readonly available = true;
  calls: IdentityCheckInput[] = [];
  constructor(public answer: IdentityCheckResult | 'throw') {}
  async check(input: IdentityCheckInput): Promise<IdentityCheckResult> {
    this.calls.push(input);
    if (this.answer === 'throw') throw new Error('timeout');
    return this.answer;
  }
}

const phoneKey = randomBytes(32);

function appWith(identity?: IdentityProvider, limiter?: MemoryLimiter) {
  const deps: PayoutDeps = { payoutKey: randomBytes(32), phoneKey, providers: { mock: new MockPayoutProvider() }, identity };
  const app = buildApp({ checks: { postgres: up, redis: up }, limiter, payouts: { pool, jwtSecret: secret, payouts: deps } });
  apps.push(app);
  return app;
}

beforeAll(async () => {
  pool = appPool();
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  // Test values only (decision S13): checks needed from ₦5,000.
  const testMoney = {
    rp_to_minor_unit_rate: { rp: 1, minor_units: 100 },
    min_payout: { bank: 100000, airtime: 20000 },
    payout_providers: { bank: 'mock', airtime: 'mock' },
    identity_check_min_kobo: 500000,
  };
  await publishConfig(pool, { country: COUNTRY, config: { ...nigeria, ...testMoney }, actor: 'test' });
});

afterAll(async () => {
  for (const app of apps) await app.close();
  await pool.end();
});

async function player(adultFrom = ADULT) {
  const userId = await insertUser(pool, adultFrom);
  await pool.query('UPDATE users SET country = $2 WHERE id = $1', [userId, COUNTRY]);
  return userId;
}

async function call(app: FastifyInstance, userId: string, method: 'GET' | 'POST', url: string, payload?: object) {
  const token = await new SignJWT({ sid: randomUUID() }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setExpirationTime('5m').sign(secret);
  return app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, payload });
}

const check = (app: FastifyInstance, userId: string, idNumber = '22212345678') =>
  call(app, userId, 'POST', '/v1/identity/check', { id_type: 'bvn', id_number: idNumber });

async function audits(userId: string) {
  const rows = await pool.query(`SELECT actor, after FROM audit_log WHERE entity = 'user' AND entity_id = $1 AND action = 'identity_check' ORDER BY at`, [userId]);
  return rows.rows;
}

describe('no provider yet (the default)', () => {
  it('says plainly that checks are not available, and from what amount they would be needed', async () => {
    const app = appWith();
    const userId = await player();
    const status = await call(app, userId, 'GET', '/v1/identity');
    expect(status.json()).toEqual({ status: 'none', checked_at: null, required_above_kobo: 500000, available: false });
    const response = await check(app, userId);
    expect(response.statusCode).toBe(503);
    expect(response.json().error).toBe('identity_unavailable');
    expect(await audits(userId)).toEqual([{ actor: `user:${userId}`, after: { outcome: 'not_available', provider: 'not_available', id_type: 'bvn' } }]);
  });
});

describe('with a provider', () => {
  it('a passed check is saved, kept, and the provider is not asked again', async () => {
    const fake = new FakeIdentity({ outcome: 'passed' });
    const app = appWith(fake);
    const userId = await player();
    const first = await check(app, userId);
    expect(first.json()).toMatchObject({ status: 'passed', available: true });
    expect(first.json().checked_at).not.toBeNull();
    expect((await check(app, userId)).json().status).toBe('passed');
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ userId, idType: 'bvn', idNumber: '22212345678', legalName: null });
  });

  it('a failed check can be tried again; the reviewer reason is audited, never shown to the player', async () => {
    const fake = new FakeIdentity({ outcome: 'failed', reason: 'name differs' });
    const app = appWith(fake);
    const userId = await player();
    const failed = await check(app, userId);
    expect(failed.json().status).toBe('failed');
    expect(JSON.stringify(failed.json())).not.toContain('name differs');
    fake.answer = { outcome: 'passed' };
    expect((await check(app, userId)).json().status).toBe('passed');
    const rows = await audits(userId);
    expect(rows.map((r) => r.after.outcome)).toEqual(['failed', 'passed']);
    expect(rows[0].after.reason).toBe('name differs');
  });

  it('a provider failure or timeout changes nothing and is logged', async () => {
    const app = appWith(new FakeIdentity('throw'));
    const userId = await player();
    const response = await check(app, userId);
    expect(response.statusCode).toBe(502);
    expect(response.json().error).toBe('identity_provider_error');
    expect((await call(app, userId, 'GET', '/v1/identity')).json().status).toBe('none');
    expect((await audits(userId))[0].after.outcome).toBe('provider_error');
  });

  it('the ID number is never stored or written to the audit log', async () => {
    const app = appWith(new FakeIdentity({ outcome: 'passed' }));
    const userId = await player();
    const number = `9${String(Math.floor(Math.random() * 1e10)).padStart(10, '0')}`;
    await check(app, userId, number);
    const audit = await pool.query(`SELECT count(*)::int AS n FROM audit_log WHERE after::text LIKE $1`, [`%${number}%`]);
    expect(audit.rows[0].n).toBe(0);
    const identity = await pool.query(`SELECT row_to_json(i)::text AS row FROM user_identity i WHERE user_id = $1`, [userId]);
    expect(identity.rows[0].row).not.toContain(number);
  });
});

describe('who can ask, and how often', () => {
  it('under-18 players cannot ask (no wallet), and the number must be 11 digits', async () => {
    const app = appWith(new FakeIdentity({ outcome: 'passed' }));
    expect((await check(app, await player(NOT_YET_ADULT))).statusCode).toBe(403);
    const adult = await player();
    expect((await check(app, adult, '1234')).statusCode).toBe(400);
    expect((await call(app, adult, 'POST', '/v1/identity/check', { id_type: 'passport', id_number: '22212345678' })).statusCode).toBe(400);
  });

  it('is rate limited like other payout checks (3 an hour in config)', async () => {
    const app = appWith(new FakeIdentity({ outcome: 'failed' }), new MemoryLimiter());
    const userId = await player();
    for (let i = 0; i < 3; i += 1) expect((await check(app, userId)).statusCode).toBe(200);
    expect((await check(app, userId)).statusCode).toBe(429);
  });
});

describe('the withdrawal hook (S2)', () => {
  it('a withdrawal at or above the set amount waits for a passed check, then goes through', async () => {
    const app = appWith(new FakeIdentity({ outcome: 'passed' }));
    const userId = await player();
    await pool.query('UPDATE users SET phone_encrypted = $2 WHERE id = $1', [userId, encryptPhone(phoneKey, '+2348031234567')]);
    await credit(pool, {
      userId, currency: 'RP', amount: 8000, reason: 'adjustment', refType: 'adjustment', refId: randomUUID(),
      policy: { dailyRpCap: 300, reviewWindowHours: 0, timezone: 'Africa/Lagos' },
    });
    const destination = (await call(app, userId, 'POST', '/v1/payout-destinations', { method: 'airtime' })).json().id;
    const withdraw = (amount: number) =>
      call(app, userId, 'POST', '/v1/withdrawals', { idempotency_key: randomUUID(), destination_id: destination, amount_rp: amount });
    const small = await withdraw(1000);
    expect(small.statusCode).toBe(200);
    const big = await withdraw(5000);
    expect(big.statusCode).toBe(409);
    expect(big.json().error).toBe('id_check_required');
    expect((await check(app, userId)).json().status).toBe('passed');
    expect((await withdraw(5000)).statusCode).toBe(200);
  });
});

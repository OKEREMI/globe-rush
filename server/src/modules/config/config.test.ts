import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { appPool } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import type { CountryConfig } from './config.schema.js';
import { getLiveConfig, publishConfig, toCreditPolicy } from './config.service.js';

const up = async () => {};
let auth: Record<string, string>;

let pool: pg.Pool;
let app: FastifyInstance;
let nigeria: CountryConfig;

function build(withAdmin = true): FastifyInstance {
  return buildApp({
    checks: { postgres: up, redis: up },
    config: { pool },
    ...(withAdmin ? { admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false } } : {}),
  });
}

beforeAll(async () => {
  pool = appPool();
  app = build();
  auth = await staffHeaders(pool, 'admin');
  nigeria = (await getLiveConfig(pool, 'NG'))!.config;
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

const publish = (country: string, payload: unknown, headers: Record<string, string> = auth) =>
  app.inject({
    method: 'POST',
    url: `/admin/config/${country}`,
    headers,
    payload: payload as object,
  });

describe('Nigeria seed config', () => {
  it('uses the approved values and leaves open decisions empty', () => {
    expect(nigeria).toMatchObject({
      timezone: 'Africa/Lagos',
      daily_rp_cap: 300,
      daily_rewarded_views: 10,
      review_window_hours: 24,
      first_withdrawal_hold_hours: 72,
      phone_reverify_inactive_days: 90,
      min_age: null,
      rp_to_minor_unit_rate: null,
      min_payout: { bank: null, airtime: null },
    });
    expect(nigeria.rewards.rp_per_round).toBeNull();
  });

  it('has every feature flag off', () => {
    expect(Object.values(nigeria.flags).every((on) => on === false)).toBe(true);
  });

  it('gives the ledger its policy', () => {
    expect(toCreditPolicy(nigeria)).toEqual({
      dailyRpCap: 300,
      reviewWindowHours: 24,
      timezone: 'Africa/Lagos',
    });
  });
});

describe('GET /v1/config', () => {
  it('returns the public config with no private fields', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/config' });
    expect(response.statusCode).toBe(200);
    const { config } = response.json();
    expect(config.daily_rp_cap).toBe(300);
    for (const secret of ['risk_thresholds', 'offerwall_share', 'payout_guardrail_pct', 'fair_play', 'risk', 'rate_limits']) {
      expect(config).not.toHaveProperty(secret);
    }
    // The support contact for the Help screen (M7 part 2), easy to change in config.
    expect(config.support).toEqual({ email: 'support@playgloberush.com', whatsapp: null });
    expect(config.network_retention_days).toBe(90);
  });

  it('answers 304 when the app already has this version', async () => {
    // Another test file may publish new rules between the two requests, which
    // correctly changes the version, so try again if that happens.
    let status = 0;
    for (let attempt = 0; attempt < 5 && status !== 304; attempt += 1) {
      const first = await app.inject({ method: 'GET', url: '/v1/config' });
      const second = await app.inject({
        method: 'GET',
        url: '/v1/config',
        headers: { 'if-none-match': first.headers.etag as string },
      });
      status = second.statusCode;
    }
    expect(status).toBe(304);
  });

  it('answers 404 for a country with no config', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/config?country=QQ' });
    expect(response.statusCode).toBe(404);
  });
});

describe('publishing config', () => {
  it('adds a new version, so a change goes live with no app update', async () => {
    expect((await publish('XA', nigeria)).json().version).toBe(1);
    const changed = { ...nigeria, daily_rp_cap: 250 };
    expect((await publish('XA', changed)).json().version).toBe(2);

    const response = await app.inject({ method: 'GET', url: '/v1/config?country=XA' });
    expect(response.json()).toMatchObject({ version: 2, config: { daily_rp_cap: 250 } });
  });

  it('keeps earlier versions and records who changed what', async () => {
    await publish('XB', nigeria);
    await publish('XB', { ...nigeria, daily_rp_cap: 200 });

    const versions = await pool.query<{ changed_by: string }>(
      `SELECT changed_by FROM country_config WHERE country = 'XB'`,
    );
    // The signed-in staff member, never a shared name.
    expect(versions.rows).toHaveLength(2);
    for (const row of versions.rows) expect(row.changed_by).toMatch(/^staff:admin-.*@test\.globerush$/);
    const audit = await pool.query<{ before: CountryConfig; after: CountryConfig }>(
      `SELECT before, after FROM audit_log WHERE entity_id = 'XB:2'`,
    );
    expect(audit.rows[0]!.before.daily_rp_cap).toBe(300);
    expect(audit.rows[0]!.after.daily_rp_cap).toBe(200);
  });

  it('gives each of several simultaneous publishes its own version', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        publishConfig(pool, { country: 'XC', config: nigeria, actor: 'test' }),
      ),
    );
    expect(results.map((r) => r.version).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it.each([
    ['a missing field', () => { const { daily_rp_cap: _omitted, ...rest } = nigeria; return rest; }],
    ['an unknown field', () => ({ ...nigeria, surprise: 1 })],
    ['a fractional value', () => ({ ...nigeria, daily_rp_cap: 1.5 })],
    ['a value in the wrong type', () => ({ ...nigeria, daily_rp_cap: '300' })],
    ['an unknown timezone', () => ({ ...nigeria, timezone: 'Mars/Base' })],
    ['a minimum age above 18', () => ({ ...nigeria, min_age: 19 })],
  ])('rejects %s', async (_label, makeConfig) => {
    const response = await publish('XD', makeConfig());
    expect(response.statusCode).toBe(400);
    expect(await getLiveConfig(pool, 'XD')).toBeNull();
  });
});

describe('admin access', () => {
  it.each([
    ['no session', {}],
    ['a wrong session', { cookie: 'gr_staff=wrong' }],
  ])('rejects %s', async (_label, headers) => {
    expect((await publish('XE', nigeria, headers)).statusCode).toBe(401);
    const read = await app.inject({ method: 'GET', url: '/admin/config/NG', headers });
    expect(read.statusCode).toBe(401);
  });

  it('only an admin may publish; a viewer can read', async () => {
    const viewer = await staffHeaders(pool, 'viewer');
    expect((await publish('XE', nigeria, viewer)).statusCode).toBe(403);
    const read = await app.inject({ method: 'GET', url: '/admin/config/NG', headers: viewer });
    expect(read.statusCode).toBe(200);
  });

  it('switches the admin endpoints off without staff logins', async () => {
    const closed = build(false);
    const response = await closed.inject({ method: 'GET', url: '/admin/config/NG', headers: auth });
    expect(response.statusCode).toBe(404);
    await closed.close();
  });
});

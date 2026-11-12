import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { appPool } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { DevSmsProvider } from '../../providers/sms/sms.provider.js';
import { Redis } from 'ioredis';
import { maskPhone, MemoryLoginCodeBook, RedisLoginCodeBook, stagingLoginCodesEnabled } from './login-codes.js';

// Staging-only "Login codes" page.
const up = async () => {};
let pool: pg.Pool;
let staging: FastifyInstance;
let production: FastifyInstance;
const NOW = Date.parse('2026-11-12T12:00:00Z');
const book = new MemoryLoginCodeBook();

beforeAll(async () => {
  pool = appPool();
  staging = buildApp({ checks: { postgres: up, redis: up }, admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now: () => NOW, loginCodes: book } });
  production = buildApp({ checks: { postgres: up, redis: up }, admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now: () => NOW } });
  // One code 20 minutes old (hidden), then two recent ones through the dev SMS provider.
  await book.record('+2348031110000', '111111', 300, NOW - 20 * 60_000);
  const sms = new DevSmsProvider(() => {}, { record: (p, c, t) => book.record(p, c, t, NOW - 60_000) });
  await sms.sendOtp('+2348031234521', '222222');
  await book.record('+2349051239999', '333333', 300, NOW - 10_000);
});

afterAll(async () => {
  await staging.close();
  await production.close();
  await pool.end();
});

describe('when the page exists', () => {
  it('only on a staging server without an SMS provider', () => {
    expect(stagingLoginCodesEnabled({ appEnv: 'staging', smsProvider: 'dev' })).toBe(true);
    expect(stagingLoginCodesEnabled({ appEnv: 'production', smsProvider: 'dev' })).toBe(false);
    expect(stagingLoginCodesEnabled({ appEnv: 'staging', smsProvider: 'infobip' })).toBe(false);
    expect(stagingLoginCodesEnabled({ appEnv: 'production', smsProvider: 'infobip' })).toBe(false);
    expect(stagingLoginCodesEnabled({ appEnv: 'development', smsProvider: 'dev' })).toBe(false);
  });

  it('masks phones before they are stored', () => {
    expect(maskPhone('+2348031234521')).toBe('0803•••4521');
    expect(maskPhone('+441134960001')).toBe('4411•••0001');
    expect(maskPhone('123')).toBe('•••');
  });
});

describe('the page on staging', () => {
  it('shows the last 15 minutes, newest first, masked, and audits every view', async () => {
    const reviewer = await staffHeaders(pool, 'reviewer');
    const response = await staging.inject({ method: 'GET', url: '/admin/staging/login-codes', headers: reviewer });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.codes.map((c: { code: string }) => c.code)).toEqual(['333333', '222222']);
    expect(body.codes[1]).toMatchObject({ phone: '0803•••4521', code: '222222' });
    expect(Date.parse(body.codes[1].expires_at) - Date.parse(body.codes[1].sent_at)).toBe(300_000);
    expect(response.body).not.toMatch(/2348031234521|8031234521/);
    const audit = await pool.query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'view_login_codes' AND actor LIKE 'staff:reviewer-%'`);
    expect(audit.rows[0].n).toBeGreaterThanOrEqual(1);
  });

  it('is for reviewers and admins only, and the console is told it exists', async () => {
    const viewer = await staffHeaders(pool, 'viewer');
    expect((await staging.inject({ method: 'GET', url: '/admin/staging/login-codes', headers: viewer })).statusCode).toBe(403);
    expect((await staging.inject({ method: 'GET', url: '/admin/staging/login-codes' })).statusCode).toBe(401);
    expect((await staging.inject({ method: 'GET', url: '/admin/staging/login-codes', headers: await staffHeaders(pool, 'admin') })).statusCode).toBe(200);
    const me = (await staging.inject({ method: 'GET', url: '/admin/auth/me', headers: viewer })).json();
    expect(me.login_codes).toBe(true);
  });
});

describe('everywhere else (production, or Infobip on)', () => {
  it('the route does not exist and the console is told so', async () => {
    const admin = await staffHeaders(pool, 'admin');
    expect((await production.inject({ method: 'GET', url: '/admin/staging/login-codes', headers: admin })).statusCode).toBe(404);
    const me = (await production.inject({ method: 'GET', url: '/admin/auth/me', headers: admin })).json();
    expect(me.login_codes).toBe(false);
  });
});

describe('the Redis book used on the server', () => {
  it('keeps masked entries for 15 minutes, newest first, at most 100', async () => {
    const redis = new Redis(process.env.REDIS_URL!);
    try {
      await redis.del('staging:login-codes');
      const redisBook = new RedisLoginCodeBook(redis);
      await redisBook.record('+2348031110000', '111111', 300, NOW - 16 * 60_000);
      for (let i = 0; i < 101; i += 1) await redisBook.record('+2348031234521', String(100000 + i), 300, NOW - 1000 + i);
      const recent = await redisBook.recent(NOW);
      expect(recent).toHaveLength(100);
      expect(recent[0]).toMatchObject({ phone: '0803•••4521', code: '100100' });
      expect(recent.some((e) => e.code === '111111')).toBe(false);
      expect((await redis.lrange('staging:login-codes', 0, -1)).join()).not.toMatch(/8031234521|8031110000/);
      const ttl = await redis.pttl('staging:login-codes');
      expect(ttl).toBeGreaterThan(14 * 60_000);
      expect(ttl).toBeLessThanOrEqual(15 * 60_000);
    } finally {
      await redis.del('staging:login-codes');
      await redis.quit();
    }
  });
});

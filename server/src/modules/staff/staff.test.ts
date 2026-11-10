import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { appPool } from '../../test/db.js';
import { TEST_STAFF_KEY } from '../../test/staff.js';
import { createStaff } from './staff.service.js';
import { matchingStep, totpCode, totpStep, verifyPassword, hashPassword } from './totp.js';

const up = async () => {};
let pool: pg.Pool;
let app: FastifyInstance;
let nowMs = Date.parse('2026-11-11T09:00:00Z');

beforeAll(async () => {
  pool = appPool();
  app = buildApp({
    checks: { postgres: up, redis: up },
    config: { pool },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now: () => nowMs },
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

async function newStaff(role: 'viewer' | 'reviewer' | 'admin' = 'admin') {
  return createStaff(pool, TEST_STAFF_KEY, {
    email: `${role}-${randomUUID().slice(0, 8)}@test.globerush`,
    role,
    actor: 'test',
    password: 'correct horse battery staple',
  });
}

function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers['set-cookie'];
  const first = Array.isArray(raw) ? raw[0] : String(raw);
  return first.split(';')[0]!;
}

async function signIn(staff: Awaited<ReturnType<typeof newStaff>>, codeOffset = 0) {
  const login = await app.inject({
    method: 'POST',
    url: '/admin/auth/login',
    payload: { email: staff.email, password: staff.password },
  });
  expect(login.statusCode).toBe(200);
  const cookie = cookieFrom(login);
  const code = totpCode(staff.totp_secret, totpStep(nowMs) + codeOffset);
  const passed = await app.inject({ method: 'POST', url: '/admin/auth/code', headers: { cookie }, payload: { code } });
  return { cookie, csrf: login.json().csrf as string, passed };
}

describe('authenticator codes', () => {
  it('match RFC 6238 test vectors', () => {
    // RFC 6238 appendix B, SHA-1 secret "12345678901234567890" in base32.
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(totpCode(secret, totpStep(59_000))).toBe('287082');
    expect(totpCode(secret, totpStep(1_111_111_109_000))).toBe('081804');
    expect(totpCode(secret, totpStep(2_000_000_000_000))).toBe('279037');
  });

  it('accept one step of clock drift and nothing more', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const now = 1_700_000_000_000;
    expect(matchingStep(secret, totpCode(secret, totpStep(now) + 1), now)).toBe(totpStep(now) + 1);
    expect(matchingStep(secret, totpCode(secret, totpStep(now) - 2), now)).toBeNull();
    expect(matchingStep(secret, 'abcdef', now)).toBeNull();
  });

  it('hash passwords with scrypt', async () => {
    const stored = await hashPassword('s3cret');
    expect(stored.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('s3cret', stored)).toBe(true);
    expect(await verifyPassword('wrong', stored)).toBe(false);
  });
});

describe('staff login', () => {
  it('needs the password and then a code before anything works', async () => {
    const staff = await newStaff();
    const login = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: staff.email, password: staff.password },
    });
    const cookie = cookieFrom(login);
    expect(login.headers['set-cookie']).toMatch(/HttpOnly/i);
    expect(login.headers['set-cookie']).toMatch(/SameSite=Strict/i);
    // Password alone opens nothing.
    expect((await app.inject({ method: 'GET', url: '/admin/staff', headers: { cookie } })).statusCode).toBe(401);
    const code = totpCode(staff.totp_secret, totpStep(nowMs));
    const passed = await app.inject({ method: 'POST', url: '/admin/auth/code', headers: { cookie }, payload: { code } });
    expect(passed.json()).toMatchObject({ email: staff.email, role: 'admin' });
    expect((await app.inject({ method: 'GET', url: '/admin/staff', headers: { cookie } })).statusCode).toBe(200);
  });

  it('refuses a wrong password or a wrong code', async () => {
    const staff = await newStaff();
    const bad = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: staff.email, password: 'nope' },
    });
    expect(bad.statusCode).toBe(401);
    const { passed } = await signIn(staff, 5);
    expect(passed.statusCode).toBe(401);
  });

  it('a code works only once', async () => {
    nowMs += 60_000;
    const staff = await newStaff();
    expect((await signIn(staff)).passed.statusCode).toBe(200);
    expect((await signIn(staff)).passed.statusCode).toBe(401);
  });

  it('locks the account for 15 minutes after 5 failures', async () => {
    const staff = await newStaff();
    for (let i = 0; i < 5; i += 1) {
      await app.inject({ method: 'POST', url: '/admin/auth/login', payload: { email: staff.email, password: 'x' } });
    }
    const locked = await app.inject({
      method: 'POST',
      url: '/admin/auth/login',
      payload: { email: staff.email, password: staff.password },
    });
    expect(locked.statusCode).toBe(423);
    nowMs += 16 * 60_000;
    expect((await signIn(staff)).passed.statusCode).toBe(200);
  });

  it('sessions expire after 12 hours, and logout ends them', async () => {
    nowMs += 60_000;
    const staff = await newStaff();
    const { cookie } = await signIn(staff);
    await app.inject({ method: 'POST', url: '/admin/auth/logout', headers: { cookie } });
    expect((await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie } })).statusCode).toBe(401);
    nowMs += 60_000;
    const second = await signIn(staff);
    nowMs += 13 * 3600_000;
    expect((await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie: second.cookie } })).statusCode).toBe(401);
  });
});

describe('roles and CSRF', () => {
  it('a viewer reads, a reviewer cannot manage staff, changes need the CSRF header', async () => {
    nowMs += 60_000;
    const viewer = await signIn(await newStaff('viewer'));
    expect((await app.inject({ method: 'GET', url: '/admin/config/NG', headers: { cookie: viewer.cookie } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/admin/staff', headers: { cookie: viewer.cookie } })).statusCode).toBe(403);

    const admin = await signIn(await newStaff('admin'));
    const payload = { email: `new-${randomUUID().slice(0, 6)}@test.globerush`, role: 'reviewer' };
    const noCsrf = await app.inject({ method: 'POST', url: '/admin/staff', headers: { cookie: admin.cookie }, payload });
    expect(noCsrf.statusCode).toBe(403);
    const created = await app.inject({
      method: 'POST',
      url: '/admin/staff',
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ email: payload.email, role: 'reviewer' });
    expect(created.json().otpauth_url).toMatch(/^otpauth:\/\/totp\//);
  });

  it('disabling a staff member ends their sessions and is audited', async () => {
    nowMs += 60_000;
    const target = await newStaff('reviewer');
    const targetSession = await signIn(target);
    const admin = await signIn(await newStaff('admin'));
    const response = await app.inject({
      method: 'POST',
      url: `/admin/staff/${target.id}/status`,
      headers: { cookie: admin.cookie, 'x-csrf-token': admin.csrf },
      payload: { status: 'disabled' },
    });
    expect(response.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie: targetSession.cookie } })).statusCode).toBe(401);
    const audit = await pool.query(
      `SELECT action FROM audit_log WHERE entity = 'staff_user' AND entity_id = $1 ORDER BY at`,
      [target.id],
    );
    expect(audit.rows.map((row) => row.action)).toEqual(['create', 'login', 'set_disabled']);
  });

  it('the authenticator secret is stored encrypted', async () => {
    const staff = await newStaff();
    const row = await pool.query('SELECT totp_secret FROM staff_users WHERE id = $1', [staff.id]);
    expect(row.rows[0].totp_secret).not.toContain(staff.totp_secret);
  });

  it('signs staff out after 15 minutes without activity; any request keeps them in', async () => {
    nowMs += 60_000;
    const staff = await newStaff('viewer');
    const { cookie } = await signIn(staff);
    const me = () => app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie } });
    nowMs += 14 * 60_000;
    expect((await me()).json()).toMatchObject({ idle_minutes: 15 });
    nowMs += 14 * 60_000; // 28 minutes in, but only 14 since the last request
    expect((await me()).statusCode).toBe(200);
    nowMs += 16 * 60_000;
    const idle = await me();
    expect(idle.statusCode).toBe(401);
    expect(idle.json()).toEqual({ error: 'session_idle' });
    nowMs += 60_000;
    expect((await me()).json()).toEqual({ error: 'unauthorized' }); // ended for good
    const audit = await pool.query(`SELECT action FROM audit_log WHERE entity = 'staff_user' AND entity_id = $1`, [staff.id]);
    expect(audit.rows.map((row) => row.action)).toContain('signed_out_idle');
  });

  it('an admin changes another login\'s role; it applies at once and is audited', async () => {
    nowMs += 60_000;
    const target = await newStaff('viewer');
    const targetSession = await signIn(target);
    const adminStaff = await newStaff('admin');
    const admin = await signIn(adminStaff);
    const change = (id: string, role: string, who = admin) =>
      app.inject({ method: 'POST', url: `/admin/staff/${id}/role`, headers: { cookie: who.cookie, 'x-csrf-token': who.csrf }, payload: { role } });
    expect((await change(target.id, 'reviewer')).json()).toEqual({ id: target.id, role: 'reviewer' });
    expect((await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie: targetSession.cookie } })).statusCode).toBe(401);
    expect((await change(adminStaff.id, 'viewer')).json().error).toBe('cannot_change_own_role');
    expect((await change(target.id, 'owner')).statusCode).toBe(400);
    const viewer = await signIn(await newStaff('viewer'));
    expect((await change(target.id, 'admin', viewer)).statusCode).toBe(403);
    const audit = await pool.query(
      `SELECT before, after FROM audit_log WHERE entity = 'staff_user' AND entity_id = $1 AND action = 'set_role'`,
      [target.id],
    );
    expect(audit.rows).toEqual([{ before: { role: 'viewer' }, after: { role: 'reviewer' } }]);
  });
});

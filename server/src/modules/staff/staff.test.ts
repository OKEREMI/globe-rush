import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { appPool } from '../../test/db.js';
import { TEST_STAFF_KEY } from '../../test/staff.js';
import { MemoryLimiter } from '../risk/rate-limit.js';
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

/** A staff login; `temporary` keeps the must-change flag a new login starts with. */
async function newStaff(role: 'viewer' | 'reviewer' | 'admin' = 'admin', temporary = false) {
  const staff = await createStaff(pool, TEST_STAFF_KEY, {
    email: `${role}-${randomUUID().slice(0, 8)}@test.globerush`,
    role,
    actor: 'test',
    password: 'correct horse battery staple',
  });
  if (!temporary) await pool.query('UPDATE staff_users SET must_change_password = false WHERE id = $1', [staff.id]);
  return staff;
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

  describe('passwords', () => {
    const post = (url: string, who: { cookie: string; csrf: string }, payload: object) =>
      app.inject({ method: 'POST', url, headers: { cookie: who.cookie, 'x-csrf-token': who.csrf }, payload });
    const code = (staff: { totp_secret: string }, offset = 0) => totpCode(staff.totp_secret, totpStep(nowMs) + offset);

    it('a temporary password must be changed before anything else works', async () => {
      nowMs += 60_000;
      const staff = await newStaff('admin', true);
      const session = await signIn(staff);
      expect(session.passed.json()).toMatchObject({ must_change_password: true });
      const me = await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie: session.cookie } });
      expect(me.json()).toMatchObject({ must_change_password: true });
      const blocked = await app.inject({ method: 'GET', url: '/admin/staff', headers: { cookie: session.cookie } });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json()).toEqual({ error: 'password_change_required' });
      nowMs += 30_000; // a fresh code
      const changed = await post('/admin/auth/password', session, { current_password: staff.password, new_password: 'Mango-Lagoon-Kettle-42', code: code(staff) });
      expect(changed.json()).toEqual({ changed: true });
      expect((await app.inject({ method: 'GET', url: '/admin/staff', headers: { cookie: session.cookie } })).statusCode).toBe(200);
      const row = await pool.query('SELECT must_change_password, password_changed_at FROM staff_users WHERE id = $1', [staff.id]);
      expect(row.rows[0].must_change_password).toBe(false);
      expect(row.rows[0].password_changed_at).not.toBeNull();
    });

    it('changing needs the current password and a fresh code, and keeps to the rules', async () => {
      nowMs += 60_000;
      const staff = await newStaff('viewer');
      const session = await signIn(staff);
      nowMs += 30_000;
      const attempt = (payload: object) => post('/admin/auth/password', session, payload);
      expect((await attempt({ current_password: 'wrong one', new_password: 'Mango-Lagoon-Kettle-42', code: code(staff) })).json().error).toBe('wrong_current_password');
      expect((await attempt({ current_password: staff.password, new_password: 'Mango-Lagoon-Kettle-42', code: code(staff, -1) })).json().error).toBe('wrong_code'); // used at sign-in
      for (const [password, error] of [
        ['short1!', 'password_too_short'],
        ['Password123!', 'password_too_common'],
        ['123456789012', 'password_too_common'],
        ['abcdefghijklmnop', 'password_too_common'],
        [`${staff.email.split('@')[0]}-secret!`, 'password_has_name'],
        [staff.password, 'password_same'],
      ] as const) {
        nowMs += 30_000;
        expect((await attempt({ current_password: staff.password, new_password: password, code: code(staff) })).json().error, password).toBe(error);
      }
    });

    it('changing ends your other sessions and keeps this one; the password is never logged', async () => {
      nowMs += 60_000;
      const staff = await newStaff('reviewer');
      const other = await signIn(staff);
      nowMs += 30_000;
      const session = await signIn(staff);
      nowMs += 30_000;
      expect((await post('/admin/auth/password', session, { current_password: staff.password, new_password: 'Quiet-Harbour-Plantain-7', code: code(staff) })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie: session.cookie } })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie: other.cookie } })).statusCode).toBe(401);
      const audit = await pool.query(`SELECT action, before, after FROM audit_log WHERE entity_id = $1`, [staff.id]);
      expect(audit.rows.map((r) => r.action)).toContain('change_password');
      expect(JSON.stringify(audit.rows)).not.toMatch(/Quiet-Harbour|correct horse/);
    });

    it('an admin resets another login\'s password: temporary, sessions ended, audited, never your own', async () => {
      nowMs += 60_000;
      const target = await newStaff('reviewer');
      const targetSession = await signIn(target);
      const adminStaff = await newStaff('admin');
      const admin = await signIn(adminStaff);
      const reset = await post(`/admin/staff/${target.id}/reset-password`, admin, {});
      expect(reset.statusCode).toBe(200);
      const temporary = reset.json().password as string;
      expect(temporary.length).toBeGreaterThanOrEqual(12);
      expect((await app.inject({ method: 'GET', url: '/admin/auth/me', headers: { cookie: targetSession.cookie } })).statusCode).toBe(401);
      nowMs += 30_000;
      const again = await signIn({ ...target, password: temporary });
      expect(again.passed.json()).toMatchObject({ must_change_password: true });
      expect((await post(`/admin/staff/${adminStaff.id}/reset-password`, admin, {})).json().error).toBe('cannot_reset_self');
      const viewer = await signIn(await newStaff('viewer'));
      expect((await post(`/admin/staff/${target.id}/reset-password`, viewer, {})).statusCode).toBe(403);
      const audit = await pool.query(`SELECT actor, after FROM audit_log WHERE entity_id = $1 AND action = 'reset_password'`, [target.id]);
      expect(audit.rows).toEqual([{ actor: `staff:${adminStaff.email}`, after: null }]);
      expect(JSON.stringify(await pool.query('SELECT * FROM audit_log WHERE entity_id = $1', [target.id]).then((r) => r.rows))).not.toContain(temporary);
    });

    it('an admin resets another login\'s authenticator (lost phone): new key and temporary password, old codes stop working', async () => {
      nowMs += 60_000;
      const target = await newStaff('viewer');
      const admin = await signIn(await newStaff('admin'));
      const reset = (await post(`/admin/staff/${target.id}/reset-2fa`, admin, {})).json();
      expect(reset.otpauth_url).toMatch(/^otpauth:\/\/totp\//);
      expect(reset.totp_secret).not.toBe(target.totp_secret);
      nowMs += 30_000;
      const oldCode = await signIn({ ...target, password: reset.password });
      expect(oldCode.passed.statusCode).toBe(401);
      nowMs += 30_000;
      const newCode = await signIn({ ...target, password: reset.password, totp_secret: reset.totp_secret });
      expect(newCode.passed.json()).toMatchObject({ must_change_password: true });
      const audit = await pool.query(`SELECT action, after FROM audit_log WHERE entity_id = $1 AND action = 'reset_2fa'`, [target.id]);
      expect(audit.rows).toEqual([{ action: 'reset_2fa', after: null }]);
    });

    it('a new login starts with a temporary password', async () => {
      const staff = await newStaff('viewer', true);
      const row = await pool.query('SELECT must_change_password FROM staff_users WHERE id = $1', [staff.id]);
      expect(row.rows[0].must_change_password).toBe(true);
    });
  });

  it('console sign-ins: at most 20 tries per address in 15 minutes (on top of the per-login lock)', async () => {
    const limited = buildApp({
      checks: { postgres: async () => {}, redis: async () => {} },
      limiter: new MemoryLimiter(),
      admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now: () => nowMs },
    });
    const tryOnce = () =>
      limited.inject({ method: 'POST', url: '/admin/auth/login', remoteAddress: '203.0.113.7', payload: { email: `nobody-${randomUUID()}@x.test`, password: 'wrong' } });
    for (let i = 0; i < 20; i += 1) expect((await tryOnce()).statusCode).toBe(401);
    expect((await tryOnce()).json()).toMatchObject({ error: 'rate_limited' });
    const elsewhere = await limited.inject({ method: 'POST', url: '/admin/auth/login', remoteAddress: '203.0.113.8', payload: { email: 'a@b.test', password: 'x' } });
    expect(elsewhere.statusCode).toBe(401);
    await limited.close();
  });
});

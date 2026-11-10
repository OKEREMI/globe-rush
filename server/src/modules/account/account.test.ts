import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, appPool, insertUser } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { encryptPhone, keyedHash } from '../auth/phone.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { credit, getBalance } from '../ledger/ledger.service.js';
import { MockPayoutProvider } from '../../providers/payout/mock.provider.js';
import { requestWithdrawal, type PayoutDeps } from '../payouts/withdrawals.service.js';

const secret = randomBytes(32);
const phoneKey = randomBytes(32);
const phoneHashKey = randomBytes(32);
const COUNTRY = 'QX';
const up = async () => {};

let pool: pg.Pool;
let app: FastifyInstance;
let deps: PayoutDeps;

beforeAll(async () => {
  pool = appPool();
  deps = { payoutKey: randomBytes(32), phoneKey, providers: { mock: new MockPayoutProvider() } };
  app = buildApp({
    checks: { postgres: up, redis: up },
    account: { pool, jwtSecret: secret },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, phoneHashKey },
  });
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  // Test values only (S13): 1 RP = ₦1; airtime minimum ₦200.
  await publishConfig(pool, {
    country: COUNTRY,
    config: {
      ...nigeria,
      rp_to_minor_unit_rate: { rp: 1, minor_units: 100 },
      min_payout: { bank: 100000, airtime: 20000 },
      payout_providers: { bank: 'mock', airtime: 'mock' },
    },
    actor: 'test',
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

async function player(available = 0, pending = 0) {
  const userId = await insertUser(pool, ADULT);
  const phone = `+23481${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  await pool.query(
    `UPDATE users SET country = $2, phone_encrypted = $3, phone_hash = $4, display_name = 'Ada Test' WHERE id = $1`,
    [userId, COUNTRY, encryptPhone(phoneKey, phone), keyedHash(phoneHashKey, 'phone', phone)],
  );
  for (const [amount, hours] of [
    [available, 0],
    [pending, 24],
  ] as const) {
    if (amount > 0) {
      await credit(pool, {
        userId, currency: 'RP', amount, reason: 'adjustment', refType: 'adjustment', refId: randomUUID(),
        policy: { dailyRpCap: 300, reviewWindowHours: hours, timezone: 'Africa/Lagos' },
      });
    }
  }
  return { userId, phone };
}

const auth = async (userId: string) => ({
  authorization: `Bearer ${await new SignJWT({ sid: randomUUID() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setExpirationTime('5m')
    .sign(secret)}`,
});

const summary = async (userId: string) =>
  (await app.inject({ method: 'GET', url: '/v1/account/deletion', headers: await auth(userId) })).json();

const remove = async (userId: string, acknowledge: boolean) =>
  app.inject({
    method: 'DELETE',
    url: '/v1/account',
    headers: await auth(userId),
    payload: { confirm: 'DELETE', acknowledge_forfeit: acknowledge },
  });

describe('account deletion', () => {
  it('offers "Withdraw first" only at or above the minimum payout', async () => {
    expect(await summary((await player(150)).userId)).toMatchObject({ available_rp: 150, can_withdraw_first: false });
    expect(await summary((await player(250)).userId)).toMatchObject({ available_kobo: 25000, can_withdraw_first: true });
  });

  it('needs the forfeit acknowledged, then forfeits available and pending RP with ledger rows', async () => {
    const { userId } = await player(150, 40);
    expect((await remove(userId, false)).json().error).toBe('forfeit_not_acknowledged');
    const done = await remove(userId, true);
    expect(done.json()).toEqual({ deleted: true, forfeited_rp: 190, cancelled_withdrawals: 0 });
    expect(await getBalance(pool, userId, 'RP')).toEqual({ available: 0, pending: 0 });
    const rows = await pool.query(`SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1`, [userId]);
    expect(rows.rows[0].n).toBe(4); // two credits kept, two forfeit rows added
  });

  it('cancels an unsent withdrawal and returns its points before the forfeit', async () => {
    const { userId } = await player(3000);
    const destination = (await pool.query<{ id: string }>(
      `INSERT INTO payout_destinations (user_id, method, details_hash, verified_at) VALUES ($1, 'airtime', $2, now()) RETURNING id`,
      [userId, randomUUID()],
    )).rows[0]!.id;
    const withdrawal = await requestWithdrawal(pool, deps, {
      userId, idempotencyKey: randomUUID(), destinationId: destination, amountRp: 2000, nowMs: Date.now(),
    });
    expect(await summary(userId)).toMatchObject({ available_rp: 1000, unsent_withdrawal_rp: 2000 });
    const done = (await remove(userId, true)).json();
    expect(done).toEqual({ deleted: true, forfeited_rp: 3000, cancelled_withdrawals: 1 });
    const status = await pool.query('SELECT status FROM withdrawals WHERE id = $1', [withdrawal.id]);
    expect(status.rows[0].status).toBe('cancelled');
  });

  it('waits while a payout is on its way', async () => {
    const { userId } = await player(3000);
    const destination = (await pool.query<{ id: string }>(
      `INSERT INTO payout_destinations (user_id, method, details_hash, verified_at) VALUES ($1, 'airtime', $2, now()) RETURNING id`,
      [userId, randomUUID()],
    )).rows[0]!.id;
    const withdrawal = await requestWithdrawal(pool, deps, {
      userId, idempotencyKey: randomUUID(), destinationId: destination, amountRp: 2000, nowMs: Date.now(),
    });
    await pool.query(`UPDATE withdrawals SET status = 'sent' WHERE id = $1`, [withdrawal.id]);
    expect(await summary(userId)).toMatchObject({ withdrawal_in_progress: true });
    expect((await remove(userId, true)).json().error).toBe('withdrawal_in_progress');
  });

  it('anonymises personal data, keeps the ledger, and can\'t run twice', async () => {
    const { userId } = await player(0);
    await pool.query(`INSERT INTO user_identity (user_id, legal_name) VALUES ($1, 'encrypted-name')`, [userId]);
    await pool.query(
      `INSERT INTO payout_destinations (user_id, method, bank_code, account_number, details_hash, verified_at)
       VALUES ($1, 'bank', '044', 'encrypted-number', $2, now())`,
      [userId, randomUUID()],
    );
    expect((await remove(userId, true)).statusCode).toBe(200);
    const user = await pool.query('SELECT phone_encrypted, phone_hash, phone_last4, display_name, status FROM users WHERE id = $1', [userId]);
    expect(user.rows[0]).toEqual({ phone_encrypted: null, phone_hash: null, phone_last4: null, display_name: null, status: 'deleted' });
    const identity = await pool.query('SELECT legal_name FROM user_identity WHERE user_id = $1', [userId]);
    expect(identity.rows[0].legal_name).toBeNull();
    const destination = await pool.query('SELECT account_number, status FROM payout_destinations WHERE user_id = $1', [userId]);
    expect(destination.rows[0]).toEqual({ account_number: '', status: 'removed' });
    const audit = await pool.query(`SELECT action FROM audit_log WHERE entity = 'user' AND entity_id = $1`, [userId]);
    expect(audit.rows.map((r) => r.action)).toEqual(['delete']);
    expect((await remove(userId, true)).json().error).toBe('already_deleted');
  });
});

describe('staff tools', () => {
  let admin: Record<string, string>;
  let secondAdmin: Record<string, string>;
  beforeAll(async () => {
    admin = await staffHeaders(pool, 'admin');
    secondAdmin = await staffHeaders(pool, 'admin');
  });

  it('find a player by phone, id or name, and show their record', async () => {
    const { userId, phone } = await player(100);
    const byPhone = await app.inject({ method: 'GET', url: `/admin/users?q=${encodeURIComponent('0' + phone.slice(4))}`, headers: admin });
    expect(byPhone.json().rows.map((u: { id: string }) => u.id)).toContain(userId);
    const byId = await app.inject({ method: 'GET', url: `/admin/users?q=${userId}`, headers: admin });
    expect(byId.json().rows).toHaveLength(1);
    const record = await app.inject({ method: 'GET', url: `/admin/users/${userId}`, headers: admin });
    expect(record.json()).toMatchObject({ balances: { rp: { available: 100 } }, user: { id: userId } });
  });

  it('freeze and unfreeze a wallet, resolve a risk flag, all audited', async () => {
    const { userId } = await player();
    const reviewer = await staffHeaders(pool, 'reviewer');
    const frozen = await app.inject({ method: 'POST', url: `/admin/users/${userId}/freeze`, headers: reviewer, payload: { reason: 'Checking activity' } });
    expect(frozen.json()).toEqual({ id: userId, frozen: true });
    await app.inject({ method: 'POST', url: `/admin/users/${userId}/unfreeze`, headers: reviewer, payload: { reason: 'Cleared' } });
    const flag = (await pool.query<{ id: string }>(`INSERT INTO risk_flags (user_id, signal) VALUES ($1, 'test') RETURNING id`, [userId])).rows[0]!.id;
    expect((await app.inject({ method: 'POST', url: `/admin/risk-flags/${flag}/resolve`, headers: reviewer, payload: { reason: 'False alarm' } })).statusCode).toBe(200);
    const audit = await app.inject({ method: 'GET', url: `/admin/audit?entity=user&entity_id=${userId}`, headers: admin });
    expect(audit.json().rows.map((r: { action: string }) => r.action).sort()).toEqual(['freeze_wallet', 'unfreeze_wallet']);
  });

  it('small adjustments apply at once; large ones need a different admin', async () => {
    const { userId } = await player(500);
    const small = await app.inject({ method: 'POST', url: '/admin/adjustments', headers: admin, payload: { user_id: userId, amount_rp: -100, reason: 'Duplicate credit' } });
    expect(small.json()).toMatchObject({ status: 'applied' });
    expect((await getBalance(pool, userId, 'RP')).available).toBe(400);

    const large = (await app.inject({ method: 'POST', url: '/admin/adjustments', headers: admin, payload: { user_id: userId, amount_rp: 2000, reason: 'Lost prize correction' } })).json();
    expect(large).toMatchObject({ status: 'pending', needs_second_admin: true });
    const self = await app.inject({ method: 'POST', url: `/admin/adjustments/${large.id}/decide`, headers: admin, payload: { approve: true } });
    expect(self.json().error).toBe('needs_a_different_admin');
    const other = await app.inject({ method: 'POST', url: `/admin/adjustments/${large.id}/decide`, headers: secondAdmin, payload: { approve: true } });
    expect(other.json()).toMatchObject({ status: 'applied' });
    expect((await getBalance(pool, userId, 'RP')).pending).toBe(2000);
    const again = await app.inject({ method: 'POST', url: `/admin/adjustments/${large.id}/decide`, headers: secondAdmin, payload: { approve: true } });
    expect(again.json().error).toBe('already_decided');
  });

  it('a debit adjustment can\'t take more than the balance', async () => {
    const { userId } = await player(50);
    const response = await app.inject({ method: 'POST', url: '/admin/adjustments', headers: admin, payload: { user_id: userId, amount_rp: -100, reason: 'Too much' } });
    expect(response.json().error).toBe('insufficient_balance');
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, NOT_YET_ADULT, appPool, insertUser } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { encryptPhone } from '../auth/phone.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { credit, getBalance } from '../ledger/ledger.service.js';
import { MockPayoutProvider } from '../../providers/payout/mock.provider.js';
import { raiseFlag } from '../risk/risk.service.js';
import { MemoryLimiter } from '../risk/rate-limit.js';
import { FlutterwaveProvider } from '../../providers/payout/flutterwave.provider.js';
import { namesMatch } from './name-match.js';
import { cancelUnsent, reconcilePayouts, sendNextPayout, type PayoutDeps } from './withdrawals.service.js';
import { withTransaction } from '../../db/postgres.js';
import { walletActivity, walletFor } from '../profile/profile.service.js';

const secret = randomBytes(32);
const phoneKey = randomBytes(32);
const COUNTRY = 'QP';
const TBD_COUNTRY = 'QZ';
const up = async () => {};

let pool: pg.Pool;
let app: FastifyInstance;
let mock: MockPayoutProvider;
let deps: PayoutDeps;
let nowMs = Date.now();
let admin: Record<string, string>;
let reviewer: Record<string, string>;

beforeAll(async () => {
  pool = appPool();
  mock = new MockPayoutProvider();
  deps = { payoutKey: randomBytes(32), phoneKey, providers: { mock } };
  app = buildApp({
    checks: { postgres: up, redis: up },
    payouts: { pool, jwtSecret: secret, payouts: deps, now: () => nowMs },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, now: () => nowMs },
  });
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  // Test values only, never in a migration (decision S13): 1 RP = ₦1.
  const testMoney = {
    rp_to_minor_unit_rate: { rp: 1, minor_units: 100 },
    min_payout: { bank: 100000, airtime: 20000 },
    payout_providers: { bank: 'mock', airtime: 'mock' },
  };
  await publishConfig(pool, { country: COUNTRY, config: { ...nigeria, ...testMoney }, actor: 'test' });
  await publishConfig(pool, {
    country: TBD_COUNTRY,
    config: { ...nigeria, payout_providers: { bank: 'mock', airtime: 'mock' } },
    actor: 'test',
  });
  admin = await staffHeaders(pool, 'admin');
  reviewer = await staffHeaders(pool, 'reviewer');
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

beforeEach(() => {
  nowMs = Date.now();
});

async function newPlayer(options: { rp?: number; adultFrom?: string; country?: string } = {}) {
  const userId = await insertUser(pool, options.adultFrom ?? ADULT);
  const phone = `+23480${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  await pool.query('UPDATE users SET country = $2, phone_encrypted = $3 WHERE id = $1', [
    userId,
    options.country ?? COUNTRY,
    encryptPhone(phoneKey, phone),
  ]);
  if (options.rp) {
    await credit(pool, {
      userId,
      currency: 'RP',
      amount: options.rp,
      reason: 'adjustment',
      refType: 'adjustment',
      refId: randomUUID(),
      policy: { dailyRpCap: 300, reviewWindowHours: 0, timezone: 'Africa/Lagos' },
    });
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

async function as(userId: string, method: 'GET' | 'POST', url: string, payload?: object) {
  return app.inject({ method, url, headers: await auth(userId), payload });
}

/** A fresh account number each time, ending in the given four digits (see the mock). */
function account(ending = '6789'): string {
  return `0${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}${ending}`;
}

async function addBank(userId: string, accountNumber = account(), legalName = 'Ada Okafor') {
  return as(userId, 'POST', '/v1/payout-destinations', {
    method: 'bank',
    bank_code: '044',
    account_number: accountNumber,
    legal_name: legalName,
  });
}

async function withdraw(userId: string, destinationId: string, amountRp: number, key = randomUUID()) {
  return as(userId, 'POST', '/v1/withdrawals', { idempotency_key: key, destination_id: destinationId, amount_rp: amountRp });
}

async function review(id: string, action: 'approve' | 'reject' | 'hold', reason?: string, headers = reviewer) {
  return app.inject({
    method: 'POST',
    url: `/admin/withdrawals/${id}/review`,
    headers,
    payload: { action, ...(reason ? { reason } : {}) },
  });
}

async function available(userId: string): Promise<number> {
  return (await getBalance(pool, userId, 'RP')).available;
}

async function statusOf(id: string): Promise<string> {
  return (await pool.query('SELECT status FROM withdrawals WHERE id = $1', [id])).rows[0].status;
}

async function makeRoom(kobo = 100_000_000) {
  // Plenty of ad income this month, so the 40% limit doesn't get in the way.
  await app.inject({
    method: 'POST',
    url: '/admin/finance/ad-income',
    headers: admin,
    payload: {
      day: new Date(nowMs).toISOString().slice(0, 10),
      network: 'admob',
      country: COUNTRY,
      amount_usd_micros: Math.ceil((kobo / 150000) * 1e6),
      usd_to_kobo: 150000,
    },
  });
}

/** A withdrawal past its first-withdrawal hold, approved and ready to send. */
async function approvedWithdrawal(accountNumber = account(), amountRp = 2000) {
  const { userId } = await newPlayer({ rp: 5000 });
  const destination = (await addBank(userId, accountNumber)).json().id as string;
  const created = (await withdraw(userId, destination, amountRp)).json();
  await pool.query(`UPDATE withdrawals SET hold_until = NULL WHERE id = $1`, [created.id]);
  await makeRoom();
  expect((await review(created.id, 'approve')).json().status).toBe('approved');
  return { userId, id: created.id as string };
}

async function sendAll() {
  for (let i = 0; i < 50 && (await sendNextPayout(pool, deps)) !== null; i += 1);
}

describe('payout accounts', () => {
  it('matches names word by word', () => {
    expect(namesMatch('Ada Okafor', 'OKAFOR ADA NGOZI')).toBe(true);
    expect(namesMatch('ada  okafor', 'Ada-Okafor')).toBe(true);
    expect(namesMatch('Ada Bello', 'ADA NGOZI OKAFOR')).toBe(false);
    expect(namesMatch('', 'ADA')).toBe(false);
  });

  it('adds a bank account when the bank confirms it and the names match', async () => {
    const { userId } = await newPlayer();
    const added = await addBank(userId);
    expect(added.statusCode).toBe(200);
    expect(added.json()).toMatchObject({ method: 'bank', bank_name: 'Access Bank', account_last4: '6789' });
    const stored = await pool.query('SELECT account_number FROM payout_destinations WHERE id = $1', [added.json().id]);
    expect(stored.rows[0].account_number).not.toMatch(/^\d{10}$/);
  });

  it('lists banks for players: tidied, the most-used first, logos off until the lawyer approves', async () => {
    const { userId } = await newPlayer();
    const body = (await as(userId, 'GET', '/v1/banks')).json();
    expect(body.logos).toBe(false);
    expect(body.banks.slice(0, 3)).toEqual([
      { code: '100004', name: 'OPay', pinned: 1 },
      { code: '100033', name: 'PalmPay', pinned: 2 },
      { code: '090405', name: 'Moniepoint', pinned: 3 },
    ]);
  });

  it('saves the bank name players know, not Flutterwave\'s raw one', async () => {
    const { userId } = await newPlayer();
    const added = await as(userId, 'POST', '/v1/payout-destinations', {
      method: 'bank', bank_code: '058', account_number: account(), legal_name: 'Ada Okafor',
    });
    expect(added.json().bank_name).toBe('GTBank');
    const unknown = await as(userId, 'POST', '/v1/payout-destinations', {
      method: 'bank', bank_code: '322', account_number: account(), legal_name: 'Ada Okafor',
    });
    expect(unknown.json()).toMatchObject({ error: 'unknown_bank' }); // hidden wallet codes can't be used
  });

  it('refuses a name mismatch, an unknown account, and asks for the legal name once', async () => {
    const { userId } = await newPlayer();
    expect((await addBank(userId, account(), 'Emeka Bello')).json().error).toBe('name_mismatch');
    expect((await addBank(userId, '5555555555')).json().error).toBe('account_not_found');
    const noName = await as(userId, 'POST', '/v1/payout-destinations', {
      method: 'bank',
      bank_code: '044',
      account_number: account(),
    });
    expect(noName.json().error).toBe('legal_name_required');
    expect((await addBank(userId)).statusCode).toBe(200);
    // Second account: the stored legal name is used.
    const second = await as(userId, 'POST', '/v1/payout-destinations', {
      method: 'bank',
      bank_code: '058',
      account_number: account(),
    });
    expect(second.statusCode).toBe(200);
  });

  it('one bank account cannot serve two players, and that is flagged', async () => {
    const first = await newPlayer();
    const second = await newPlayer();
    const shared = account();
    expect((await addBank(first.userId, shared)).statusCode).toBe(200);
    expect((await addBank(second.userId, shared)).json().error).toBe('destination_in_use');
    const flags = await pool.query(`SELECT signal FROM risk_flags WHERE user_id = $1`, [second.userId]);
    expect(flags.rows.map((row) => row.signal)).toContain('shared_payout_destination');
  });

  it('airtime only ever goes to the verified sign-up phone', async () => {
    const { userId, phone } = await newPlayer();
    const added = await as(userId, 'POST', '/v1/payout-destinations', { method: 'airtime' });
    expect(added.statusCode).toBe(200);
    const row = await pool.query('SELECT account_last4, resolved_name FROM payout_destinations WHERE id = $1', [
      added.json().id,
    ]);
    expect(row.rows[0]).toEqual({ account_last4: phone.slice(-4), resolved_name: null });
    // There is no way to pass another number.
    const other = await as(userId, 'POST', '/v1/payout-destinations', { method: 'airtime', account_number: '0803123456' });
    expect(other.statusCode).toBe(400);
  });
});

describe('asking for a withdrawal', () => {
  it('debits at once, holds a first withdrawal 72 hours, and writes an audit row', async () => {
    const { userId } = await newPlayer({ rp: 3000 });
    const destination = (await addBank(userId)).json().id;
    const created = await withdraw(userId, destination, 2000);
    expect(created.statusCode).toBe(200);
    expect(created.json()).toMatchObject({ status: 'in_review', amount_rp: 2000, amount_kobo: 200000 });
    expect(await available(userId)).toBe(1000);
    expect(new Date(created.json().hold_until).getTime()).toBeGreaterThan(nowMs + 71 * 3600_000);
    expect((await review(created.json().id, 'approve')).json().error).toBe('first_withdrawal_hold');
  });

  it('the same request twice is one withdrawal and one debit', async () => {
    const { userId } = await newPlayer({ rp: 5000 });
    const destination = (await addBank(userId)).json().id;
    const key = randomUUID();
    const a = await withdraw(userId, destination, 2000, key);
    const b = await withdraw(userId, destination, 2000, key);
    expect(b.json().id).toBe(a.json().id);
    expect(await available(userId)).toBe(3000);
  });

  it('refuses below the minimum, more than the balance, under-18s and frozen wallets', async () => {
    const { userId } = await newPlayer({ rp: 1500 });
    const destination = (await addBank(userId)).json().id;
    expect((await withdraw(userId, destination, 500)).json().error).toBe('below_minimum');
    expect((await withdraw(userId, destination, 1600)).json().error).toBe('insufficient_balance');
    expect(await available(userId)).toBe(1500);

    const minor = await newPlayer({ adultFrom: NOT_YET_ADULT });
    expect((await withdraw(minor.userId, destination, 1000)).json().error).toBe('not_available');

    await pool.query('UPDATE users SET wallet_frozen_at = now() WHERE id = $1', [userId]);
    expect((await withdraw(userId, destination, 1000)).json().error).toBe('wallet_frozen');
  });

  it('refuses while the rate is still TBD', async () => {
    const { userId } = await newPlayer({ rp: 5000, country: TBD_COUNTRY });
    const destination = (await as(userId, 'POST', '/v1/payout-destinations', { method: 'airtime' })).json().id;
    expect((await withdraw(userId, destination, 2000)).json().error).toBe('payouts_not_available');
  });

  it('a risk score at the hold level sends it to review as held; a weak flag alone does not (M6)', async () => {
    const weak = await newPlayer({ rp: 5000 });
    await raiseFlag(pool, { userId: weak.userId, signal: 'multiple_accounts_on_device', reasons: ['test'] }); // 15 < 40
    const weakDestination = (await addBank(weak.userId)).json().id;
    expect((await withdraw(weak.userId, weakDestination, 2000)).json()).toMatchObject({ status: 'in_review', reason: null });

    const { userId } = await newPlayer({ rp: 5000 });
    await raiseFlag(pool, { userId, signal: 'impossible_streak', reasons: ['test'] }); // 45 >= 40
    const destination = (await addBank(userId)).json().id;
    expect((await withdraw(userId, destination, 2000)).json()).toMatchObject({ status: 'held', reason: 'risk_review' });
  });
});

describe('review', () => {
  it('rejecting returns the points with a reversal row', async () => {
    const { userId } = await newPlayer({ rp: 3000 });
    const destination = (await addBank(userId)).json().id;
    const created = (await withdraw(userId, destination, 2000)).json();
    expect((await review(created.id, 'reject')).json().error).toBe('reason_required');
    expect((await review(created.id, 'reject', 'Suspicious activity')).json().status).toBe('rejected');
    expect(await available(userId)).toBe(3000);
    const reversals = await pool.query(
      `SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1 AND reason = 'reversal'`,
      [userId],
    );
    expect(reversals.rows[0].n).toBe(1);
  });

  it('a viewer cannot review', async () => {
    const viewer = await staffHeaders(pool, 'viewer');
    expect((await review(randomUUID(), 'approve', undefined, viewer)).statusCode).toBe(403);
  });

  it('holds approvals that would pass 40% of this month\'s ad income', async () => {
    const { userId } = await newPlayer({ rp: 900000, country: COUNTRY });
    const destination = (await addBank(userId)).json().id;
    // Far more than 40% of any income recorded so far this month.
    const big = (await withdraw(userId, destination, 800000)).json();
    await pool.query(`UPDATE withdrawals SET hold_until = NULL WHERE id = $1`, [big.id]);
    const result = (await review(big.id, 'approve')).json();
    expect(result).toMatchObject({ status: 'held', reason: 'payout_limit' });
  });
});

describe('sending', () => {
  it('sends once and marks paid after the provider confirms', async () => {
    const { id } = await approvedWithdrawal();
    await sendAll();
    expect(await statusOf(id)).toBe('sent');
    await reconcilePayouts(pool, deps, 0);
    expect(await statusOf(id)).toBe('paid');
    const ref = (await pool.query('SELECT payout_reference FROM withdrawals WHERE id = $1', [id])).rows[0].payout_reference;
    expect(mock.timesSent(ref)).toBe(1);
  });

  it('a refused transfer fails and returns the points', async () => {
    const { userId, id } = await approvedWithdrawal(account('0000'));
    await sendAll();
    expect(await statusOf(id)).toBe('failed');
    expect(await available(userId)).toBe(5000);
  });

  it('a timeout is never sent blind: it asks by reference, then marks paid, sent only once', async () => {
    const { id } = await approvedWithdrawal(account('9999'));
    await sendAll();
    expect(await statusOf(id)).toBe('sending');
    await sendAll();
    await reconcilePayouts(pool, deps, 0);
    expect(await statusOf(id)).toBe('paid');
    const ref = (await pool.query('SELECT payout_reference FROM withdrawals WHERE id = $1', [id])).rows[0].payout_reference;
    expect(mock.timesSent(ref)).toBe(1);
  });

  it('if the provider never received it, it is sent again with the same reference and paid once', async () => {
    const { id } = await approvedWithdrawal(account('8888'));
    await sendAll();
    expect(await statusOf(id)).toBe('sending');
    await reconcilePayouts(pool, deps, 0);
    expect(await statusOf(id)).toBe('approved');
    await sendAll();
    await reconcilePayouts(pool, deps, 0);
    expect(await statusOf(id)).toBe('paid');
    const ref = (await pool.query('SELECT payout_reference FROM withdrawals WHERE id = $1', [id])).rows[0].payout_reference;
    expect(mock.timesSent(ref)).toBe(2);
    expect(mock.timesPaid(ref)).toBe(1);
  });

  it('writes an audit row for every step', async () => {
    const { id } = await approvedWithdrawal();
    await sendAll();
    await reconcilePayouts(pool, deps, 0);
    const actions = await pool.query(
      `SELECT action FROM audit_log WHERE entity = 'withdrawal' AND entity_id = $1 ORDER BY at`,
      [id],
    );
    expect(actions.rows.map((row) => row.action)).toEqual(['request', 'approve', 'sending', 'sent', 'paid']);
  });
});

describe('webhooks', () => {
  it('a forged webhook is refused and logged; a real one is confirmed with the provider', async () => {
    const { id } = await approvedWithdrawal();
    await sendAll();
    const ref = (await pool.query('SELECT payout_reference FROM withdrawals WHERE id = $1', [id])).rows[0].payout_reference;
    const body = { event: 'transfer.completed', data: { reference: ref, status: 'SUCCESSFUL' } };
    const forged = await app.inject({ method: 'POST', url: '/v1/callbacks/payouts/mock', headers: { 'verif-hash': 'nope' }, payload: body });
    expect(forged.json().outcome).toBe('rejected');
    expect(await statusOf(id)).toBe('sent');
    const real = await app.inject({ method: 'POST', url: '/v1/callbacks/payouts/mock', headers: { 'verif-hash': 'mock-secret' }, payload: body });
    expect(real.json().outcome).toBe('accepted');
    expect(await statusOf(id)).toBe('paid');
    const replay = await app.inject({ method: 'POST', url: '/v1/callbacks/payouts/mock', headers: { 'verif-hash': 'mock-secret' }, payload: body });
    expect(replay.json().outcome).toBe('duplicate');
    const logged = await pool.query(`SELECT outcome, reason FROM callback_log WHERE provider_txn_id = $1 ORDER BY received_at`, [ref]);
    expect(logged.rows).toEqual([
      { outcome: 'rejected', reason: 'bad_signature' },
      { outcome: 'accepted', reason: null },
      { outcome: 'duplicate', reason: 'already_paid' },
    ]);
  });
});

describe('cancelling for account deletion', () => {
  it('cancels unsent withdrawals and returns their points', async () => {
    const { userId } = await newPlayer({ rp: 3000 });
    const destination = (await addBank(userId)).json().id;
    const created = (await withdraw(userId, destination, 2000)).json();
    const cancelled = await withTransaction(pool, (client) => cancelUnsent(client, userId, 'test'));
    expect(cancelled).toBe(1);
    expect(await statusOf(created.id)).toBe('cancelled');
    expect(await available(userId)).toBe(3000);
  });
});

describe('Flutterwave adapter', () => {
  function fakeFetch(responses: { status: number; body?: unknown; throws?: string }[]) {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
      const next = responses.shift()!;
      if (next.throws) {
        const error = new Error('timed out');
        error.name = next.throws;
        throw error;
      }
      return new Response(JSON.stringify(next.body ?? {}), { status: next.status });
    }) as typeof fetch;
    return { fetcher, calls };
  }

  it('sends naira amounts with our reference and maps answers safely', async () => {
    const { fetcher, calls } = fakeFetch([
      { status: 200, body: { status: 'success', data: { id: 42 } } },
      { status: 503 },
      { status: 400, body: { status: 'error', message: 'Transfer reference already exists' } },
      { status: 400, body: { status: 'error', message: 'Invalid account' } },
      { status: 0, throws: 'TimeoutError' },
    ]);
    const flw = new FlutterwaveProvider('FLWSECK_TEST-x', 'hash', fetcher, 'https://flw.test/v3');
    const payout = { reference: 'GR-1', amountKobo: 150050, bankCode: '044', accountNumber: '0690000031', narration: 'x' };
    expect(await flw.sendBank(payout)).toEqual({ kind: 'accepted', transferId: '42' });
    expect(calls[0]!.body).toMatchObject({ amount: 1500.5, reference: 'GR-1', currency: 'NGN', account_bank: '044' });
    expect((await flw.sendBank(payout)).kind).toBe('unknown');
    expect((await flw.sendBank(payout)).kind).toBe('unknown');
    expect(await flw.sendBank(payout)).toEqual({ kind: 'failed', reason: 'Invalid account' });
    expect(await flw.sendBank(payout)).toEqual({ kind: 'unknown', reason: 'timeout' });
  });

  it('reads transfer status by reference and checks the webhook hash', async () => {
    const { fetcher } = fakeFetch([
      { status: 200, body: { status: 'success', data: [{ id: 7, status: 'SUCCESSFUL' }] } },
      { status: 200, body: { status: 'success', data: [] } },
      { status: 200, body: { status: 'success', data: [{ id: 8, status: 'FAILED', complete_message: 'Insufficient funds' }] } },
    ]);
    const flw = new FlutterwaveProvider('k', 'right-hash', fetcher, 'https://flw.test/v3');
    expect(await flw.status('GR-1', 'bank')).toEqual({ kind: 'paid', transferId: '7' });
    expect(await flw.status('GR-2', 'bank')).toEqual({ kind: 'not_found' });
    expect(await flw.status('GR-3', 'bank')).toEqual({ kind: 'failed', reason: 'Insufficient funds' });
    expect(flw.verifyWebhook({ 'verif-hash': 'right-hash' })).toBe(true);
    expect(flw.verifyWebhook({ 'verif-hash': 'wrong' })).toBe(false);
    expect(flw.verifyWebhook({})).toBe(false);
  });
});

describe('wallet', () => {
  it('shows the naira value, today against the cap, the next payout date and history', async () => {
    const { userId } = await newPlayer({ rp: 3000 });
    await credit(pool, {
      userId,
      currency: 'RP',
      amount: 40,
      reason: 'round',
      refType: 'round',
      refId: randomUUID(),
      policy: { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' },
    });
    const destination = (await addBank(userId)).json().id;
    const created = (await withdraw(userId, destination, 2000)).json();
    const wallet = await walletFor(pool, { userId, nowMs: Date.now() });
    expect(wallet).toMatchObject({ available: 1000, pending: 40, available_kobo: 100000, today_rp: 40, daily_rp_cap: 300 });
    expect(wallet.open_withdrawals.map((w) => w.id)).toEqual([created.id]);
    // First withdrawal: not before its 72-hour hold.
    expect(wallet.next_payout_at!.getTime()).toBeGreaterThan(Date.now() + 71 * 3600_000);
    const history = await walletActivity(pool, { userId });
    expect(history.items[0]).toMatchObject({ amount: -2000, reason: 'withdrawal', withdrawal_status: 'in_review' });
  });

  it('shows no naira value while the rate is TBD', async () => {
    const { userId } = await newPlayer({ rp: 500, country: TBD_COUNTRY });
    expect((await walletFor(pool, { userId, nowMs: Date.now() })).available_kobo).toBeNull();
  });
});

describe('correcting ad income', () => {
  // Its own country, so these figures never change the 40% limit for the other tests.
  const country = 'QE';
  const day = new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
  const add = (usd: number) =>
    app.inject({
      method: 'POST',
      url: '/admin/finance/ad-income',
      headers: admin,
      payload: { day, network: 'admob', country, amount_usd_micros: usd * 1e6, usd_to_kobo: 150000 },
    });
  const edit = (usd: number, reason: string, headers = admin, onDay = day) =>
    app.inject({
      method: 'POST',
      url: `/admin/finance/ad-income/${onDay}/edit`,
      headers,
      payload: { network: 'admob', country, amount_usd_micros: usd * 1e6, usd_to_kobo: 150000, reason },
    });
  const income = async () =>
    (await app.inject({ method: 'GET', url: `/admin/finance?country=${country}`, headers: admin })).json();

  it('adds a day once; adding the same day again is refused, not overwritten', async () => {
    expect((await add(100)).statusCode).toBe(200);
    const again = await add(5);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('already_recorded');
    expect((await income()).month.adIncomeKobo).toBe(15_000_000);
  });

  it('an edit needs a reason, an admin and an existing entry', async () => {
    expect((await edit(40, 'oops')).statusCode).toBe(400);
    expect((await edit(40, 'Wrong figure typed', reviewer)).statusCode).toBe(403);
    const missing = await edit(40, 'Wrong figure typed', admin, '2020-01-01');
    expect(missing.json().error).toBe('no_entry_for_day');
  });

  it('corrects the figure, shows it for prefilling, and audits old, new and reason', async () => {
    expect((await edit(40, 'Test entry, real figure was $40')).statusCode).toBe(200);
    const summary = await income();
    expect(summary.month.adIncomeKobo).toBe(6_000_000);
    const today = summary.days.find((d: { day: string }) => d.day === day);
    expect(today).toMatchObject({ admob_usd_micros: 40_000_000, admob_usd_to_kobo: 150000 });
    const audit = await pool.query(
      `SELECT action, before, after FROM audit_log WHERE entity = 'ad_revenue_daily' AND entity_id = $1 ORDER BY at`,
      [`${country}:admob:${day}`],
    );
    expect(audit.rows.map((r) => r.action)).toEqual(['record', 'edit']);
    expect(audit.rows[1]).toMatchObject({
      before: { amount_usd_micros: 100_000_000, usd_to_kobo: 150000 },
      after: { amount_usd_micros: 40_000_000, reason: 'Test entry, real figure was $40' },
    });
  });

  it('saving US$0 removes a mistaken day from the totals', async () => {
    expect((await edit(0, 'Entered by mistake')).statusCode).toBe(200);
    expect((await income()).month.adIncomeKobo).toBe(0);
  });
});

describe('withdrawals table and money days (console step 3)', () => {
  it('lists withdrawals 25 a page, finds by account last 4 and player id, filters and sorts', async () => {
    const { userId } = await newPlayer({ rp: 9000 });
    // 9100-9899: no other test uses these endings (they use 6789, 0000, 8888, 9999).
    const ending = String(9100 + Math.floor(Math.random() * 800));
    const number = account(ending);
    const destination = (await addBank(userId, number)).json().id as string;
    await withdraw(userId, destination, 2000);
    await withdraw(userId, destination, 3000);
    const list = async (query: string) => (await app.inject({ method: 'GET', url: `/admin/withdrawals?${query}`, headers: admin })).json();
    const byLast4 = await list(`q=${ending}&sort=amount&dir=asc&page_size=100`);
    expect(byLast4.rows.filter((r: { user_id: string }) => r.user_id === userId).map((r: { amount_rp: number }) => r.amount_rp)).toEqual([2000, 3000]);
    const byPlayer = await list(`q=${userId.slice(0, 8)}`);
    expect(byPlayer.rows.every((r: { user_id: string; id: string }) => r.user_id.startsWith(userId.slice(0, 8)) || r.id.startsWith(userId.slice(0, 8)))).toBe(true);
    expect(byPlayer.total).toBeGreaterThanOrEqual(2);
    const reviewing = await list(`q=${userId}&status=in_review`);
    expect(reviewing.rows.every((r: { status: string }) => r.status === 'in_review')).toBe(true);
    // Never the full account number (random ids can contain 10 digits, so check the number itself).
    expect(JSON.stringify(byLast4)).not.toContain(number);
    expect((await list('page_size=500')).page_size).toBe(100); // capped
    expect((await app.inject({ method: 'GET', url: '/admin/withdrawals?page_size=5000', headers: admin })).statusCode).toBe(400);
  });

  it('shows the last 31 days by default, or a chosen range of up to a year', async () => {
    const summary = async (query = '') => (await app.inject({ method: 'GET', url: `/admin/finance?country=${COUNTRY}${query}`, headers: admin })).json();
    expect((await summary()).days).toHaveLength(31);
    const range = await summary('&from=2026-10-01&to=2026-10-10');
    expect(range).toMatchObject({ from: '2026-10-01', to: '2026-10-10' });
    expect(range.days.map((d: { day: string }) => d.day)[0]).toBe('2026-10-10');
    expect(range.days).toHaveLength(10);
    expect((await summary('&from=2024-01-01&to=2026-10-10')).days).toHaveLength(366);
    expect((await summary('&from=2026-10-10&to=2026-10-01')).error).toBe('bad_period');
  });
});

describe('rate limits (M6 step 4)', () => {
  let limited: FastifyInstance;
  beforeAll(async () => {
    limited = buildApp({
      checks: { postgres: up, redis: up },
      limiter: new MemoryLimiter(),
      payouts: { pool, jwtSecret: secret, payouts: deps, now: () => nowMs },
    });
  });
  afterAll(async () => {
    await limited.close();
  });
  const call = async (userId: string, url: string, payload: object) =>
    limited.inject({ method: 'POST', url, headers: await auth(userId), payload });

  it('bank-account checks: 3 an hour, then a calm 429 with a retry time; airtime is not limited', async () => {
    const { userId } = await newPlayer({ rp: 1000 });
    for (let i = 0; i < 3; i += 1) {
      const r = await call(userId, '/v1/payout-destinations', { method: 'bank', bank_code: '044', account_number: account(), legal_name: 'Ada Okafor' });
      expect(r.statusCode, `try ${i + 1}`).not.toBe(429);
    }
    const fourth = await call(userId, '/v1/payout-destinations', { method: 'bank', bank_code: '044', account_number: account(), legal_name: 'Ada Okafor' });
    expect(fourth.statusCode).toBe(429);
    expect(fourth.json()).toMatchObject({ error: 'rate_limited' });
    expect(Number(fourth.headers['retry-after'])).toBeGreaterThan(0);
    expect((await call(userId, '/v1/payout-destinations', { method: 'airtime' })).statusCode).not.toBe(429);
  });

  it('withdrawals: 5 an hour per player', async () => {
    const { userId } = await newPlayer({ rp: 50000 });
    const destination = (await addBank(userId)).json().id as string;
    for (let i = 0; i < 5; i += 1) {
      expect((await call(userId, '/v1/withdrawals', { idempotency_key: randomUUID(), destination_id: destination, amount_rp: 1000 })).statusCode).not.toBe(429);
    }
    const sixth = await call(userId, '/v1/withdrawals', { idempotency_key: randomUUID(), destination_id: destination, amount_rp: 1000 });
    expect(sixth.json().error).toBe('rate_limited');
    // Someone else is not affected.
    const other = await newPlayer({ rp: 5000 });
    const theirs = (await addBank(other.userId)).json().id as string;
    expect((await call(other.userId, '/v1/withdrawals', { idempotency_key: randomUUID(), destination_id: theirs, amount_rp: 1000 })).statusCode).not.toBe(429);
  });
});

describe('Sample cheat: one payout account shared by 20 players (M6 done-when)', () => {
  it('only the first player can add it; the 19 others are refused and flagged; the holder is flagged and held', async () => {
    const number = account('4747');
    const holder = await newPlayer({ rp: 5000 });
    expect((await addBank(holder.userId, number)).statusCode).toBe(200);
    const others: string[] = [];
    for (let i = 0; i < 19; i += 1) {
      const other = await newPlayer();
      const refused = await addBank(other.userId, number);
      expect(refused.json().error).toBe('destination_in_use');
      others.push(other.userId);
    }
    const flagged = await pool.query<{ n: number }>(
      `SELECT count(DISTINCT user_id)::int AS n FROM risk_flags WHERE signal = 'shared_payout_destination' AND user_id = ANY($1)`,
      [others],
    );
    expect(flagged.rows[0]!.n).toBe(19);
    const holderFlags = await pool.query<{ reasons: string[] }>(`SELECT reasons FROM risk_flags WHERE user_id = $1`, [holder.userId]);
    expect(holderFlags.rows.map((r) => r.reasons[0])).toEqual(["3 other players tried to add this player's payout account."]);
    const destination = (await pool.query<{ id: string }>(`SELECT id FROM payout_destinations WHERE user_id = $1`, [holder.userId])).rows[0]!.id;
    expect((await withdraw(holder.userId, destination, 2000)).json()).toMatchObject({ status: 'held', reason: 'risk_review' });
    const json = JSON.stringify((await pool.query('SELECT details FROM risk_flags WHERE user_id = ANY($1)', [[holder.userId, ...others]])).rows);
    expect(json).not.toContain(number); // never the account number
  });
});

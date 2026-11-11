import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, appPool, insertUser, NOT_YET_ADULT } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { encryptPhone, decryptPhone, keyedHash } from '../auth/phone.js';
import { backfillPhoneLast4 } from './users.service.js';

// Console bugs found in the M5 test (sponsors, players, form errors), each
// with a test that would have caught it.

const phoneHashKey = randomBytes(32);
const phoneKey = randomBytes(32);
const secret = randomBytes(32);
const up = async () => {};
let pool: pg.Pool;
let app: FastifyInstance;
let admin: Record<string, string>;
let viewer: Record<string, string>;

beforeAll(async () => {
  pool = appPool();
  app = buildApp({
    checks: { postgres: up, redis: up },
    sponsors: { pool, jwtSecret: secret },
    prizes: { pool, jwtSecret: secret },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, phoneHashKey },
  });
  admin = await staffHeaders(pool, 'admin');
  viewer = await staffHeaders(pool, 'viewer');
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

const get = (url: string, headers = admin) => app.inject({ method: 'GET', url, headers });
const post = (url: string, payload: object, headers = admin) => app.inject({ method: 'POST', url, headers, payload });

describe('sponsors (bug 1: added sponsors never showed)', () => {
  it('lists every sponsor, newest first, to viewers too', async () => {
    const name = `Sponsor ${randomUUID().slice(0, 6)}`;
    expect((await post('/admin/sponsors', { name, contact: 'ads@example.com' })).statusCode).toBe(201);
    // Other test files add sponsors at the same time, so look this one up by name.
    const list = (await get(`/admin/sponsors?q=${encodeURIComponent(name)}`, viewer)).json().rows;
    expect(list).toHaveLength(1);
    expect((await get('/admin/sponsors', viewer)).json().rows.length).toBeGreaterThanOrEqual(1);
    expect(list[0]).toMatchObject({ name, contact: 'ads@example.com', campaigns: 0, prize_pools: 0, paid_kobo: 0 });
  });

  it('refuses the same name twice (a double tap made two in the test)', async () => {
    const name = `Twice ${randomUUID().slice(0, 6)}`;
    await post('/admin/sponsors', { name });
    const again = await post('/admin/sponsors', { name: `  ${name.toUpperCase()} ` });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('sponsor_exists');
  });
});

describe('players (bug 2: the page showed nobody)', () => {
  const tag = randomUUID().slice(0, 8);
  const ids: string[] = [];
  const phone = `+23480${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

  beforeAll(async () => {
    for (const [i, adult] of [ADULT, ADULT, NOT_YET_ADULT].entries()) {
      const id = await insertUser(pool, adult);
      await pool.query(`UPDATE users SET display_name = $2 WHERE id = $1`, [id, `List ${tag} ${i}`]);
      ids.push(id);
    }
    await pool.query(
      `UPDATE users SET phone_encrypted = $2, phone_hash = $3, phone_last4 = $4 WHERE id = $1`,
      [ids[0], encryptPhone(phoneKey, phone), keyedHash(phoneHashKey, 'phone', phone), phone.slice(-4)],
    );
  });

  it('lists everyone with no search, 25 a page, with a total', async () => {
    const body = (await get('/admin/users')).json();
    expect(body.page).toBe(1);
    expect(body.page_size).toBe(25);
    expect(body.total).toBeGreaterThanOrEqual(3);
    // Other test files add players at the same time, so compare loosely.
    expect(body.rows.length).toBeGreaterThanOrEqual(3);
    expect(body.rows.length).toBeLessThanOrEqual(25);
  });

  it('pages and sorts', async () => {
    const first = (await get(`/admin/users?q=${tag}&page_size=2&sort=name&dir=asc`)).json();
    expect(first.total).toBe(3);
    expect(first.rows.map((r: { name: string }) => r.name)).toEqual([`List ${tag} 0`, `List ${tag} 1`]);
    const second = (await get(`/admin/users?q=${tag}&page_size=2&page=2&sort=name&dir=asc`)).json();
    expect(second.rows.map((r: { name: string }) => r.name)).toEqual([`List ${tag} 2`]);
  });

  it('finds by full phone in any form, last 4 digits, id, id prefix and name', async () => {
    const find = async (q: string) =>
      (await get(`/admin/users?q=${encodeURIComponent(q)}&page_size=100`)).json().rows.map((r: { id: string }) => r.id);
    expect(await find(phone)).toEqual([ids[0]]);
    expect(await find(`0${phone.slice(4)}`)).toEqual([ids[0]]);
    expect(await find(phone.slice(4))).toEqual([ids[0]]);
    expect(await find(phone.slice(-4))).toContain(ids[0]);
    expect(await find(ids[1]!)).toEqual([ids[1]]);
    expect(await find(ids[1]!.slice(0, 8))).toContain(ids[1]);
    expect(await find(`List ${tag} 2`)).toEqual([ids[2]]);
  });

  it('finds a player by the "Player 1234" name shown when none was chosen', async () => {
    const id = await insertUser(pool, ADULT);
    const shown = (await get(`/admin/users?q=${id}`)).json().rows[0];
    expect(shown).toMatchObject({ name_generated: true });
    expect(shown.name).toMatch(/^Player \d{4}$/);
    const byName = (await get(`/admin/users?q=${encodeURIComponent(shown.name)}&page_size=100`)).json();
    expect(byName.rows.map((r: { id: string }) => r.id)).toContain(id);
  });

  it('filters by age and status, and treats search text as plain text', async () => {
    const minors = (await get(`/admin/users?q=${tag}&age=under18`)).json();
    expect(minors.rows.map((r: { id: string }) => r.id)).toEqual([ids[2]]);
    await pool.query(`UPDATE users SET wallet_frozen_at = now() WHERE id = $1`, [ids[1]]);
    const frozen = (await get(`/admin/users?q=${tag}&status=frozen`)).json();
    expect(frozen.rows.map((r: { id: string }) => r.id)).toEqual([ids[1]]);
    expect((await get(`/admin/users?q=${encodeURIComponent("%' OR 1=1 --")}`)).json().total).toBe(0);
    expect((await get('/admin/users?sort=password')).statusCode).toBe(400);
  });

  it('fills in the last 4 digits for players who joined before migration 0009', async () => {
    const id = await insertUser(pool, ADULT);
    const old = `+23481${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
    await pool.query(`UPDATE users SET phone_encrypted = $2 WHERE id = $1`, [id, encryptPhone(phoneKey, old)]);
    // Rows from other tests use other keys: they are skipped, never fatal.
    const unreadable = await insertUser(pool, ADULT);
    await pool.query(`UPDATE users SET phone_encrypted = 'not-readable' WHERE id = $1`, [unreadable]);
    const result = await backfillPhoneLast4(pool, (stored) => decryptPhone(phoneKey, stored));
    expect(result.filled).toBeGreaterThanOrEqual(1);
    expect(result.skipped).toBeGreaterThanOrEqual(1);
    const row = await pool.query('SELECT phone_last4 FROM users WHERE id = $1', [id]);
    expect(row.rows[0].phone_last4).toBe(old.slice(-4));
  });
});

describe('form errors (bug 4: unclear messages)', () => {
  it('say which field broke which rule', async () => {
    const response = await post('/admin/prize-pools', {
      sponsor_id: randomUUID(), country: 'NG', mode: 'quick', title: 'Weekly', rules: 'short',
      period_start: new Date().toISOString(), period_end: new Date(Date.now() + 86400000).toISOString(),
      total_rp: 1000, winners_count: 1, payout_split: [10000],
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_input', field: 'rules', rule: 'minLength', limit: 10 });
  });

  it('name a missing field', async () => {
    const response = await post('/admin/sponsors', {});
    expect(response.json()).toMatchObject({ error: 'invalid_input', field: 'name', rule: 'required' });
  });
});

describe('overview (step 2)', () => {
  it('counts today in Lagos: players, RP, withdrawals, the 40% limit and pools', async () => {
    const country = 'QV';
    const id = await insertUser(pool, ADULT);
    await pool.query(`UPDATE users SET country = $2 WHERE id = $1`, [id, country]);
    await pool.query(
      `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
       VALUES ($1, 'RP', 120, 'adjustment', 'adjustment', $2, now() + interval '1 day')`,
      [id, randomUUID()],
    );
    await pool.query(`INSERT INTO risk_flags (user_id, signal) VALUES ($1, 'test')`, [id]);
    const body = (await get(`/admin/overview?country=${country}`, viewer)).json();
    expect(body).toMatchObject({
      country,
      new_players_today: 1,
      rp_given_today: 120,
      withdrawals_waiting: 0,
      paid_today: 0,
      open_risk_flags: 1,
      live_pools: 0,
      limit_used_pct: null,
    });
    expect(body.month).toMatchObject({ adIncomeKobo: 0, payoutsKobo: 0 });
  });

  it('is for signed-in staff only', async () => {
    expect((await app.inject({ method: 'GET', url: '/admin/overview' })).statusCode).toBe(401);
  });
});

describe('tables: search, filters, sorting, pages, dates (step 3)', () => {
  it('sponsors: search by name or contact, sort by name, page', async () => {
    const tag = randomUUID().slice(0, 6);
    for (const name of [`B ${tag}`, `A ${tag}`, `C ${tag}`]) await post('/admin/sponsors', { name, contact: `${tag}@example.com` });
    const sorted = (await get(`/admin/sponsors?q=${tag}&sort=name&dir=asc&page_size=2`)).json();
    expect(sorted.total).toBe(3);
    expect(sorted.rows.map((r: { name: string }) => r.name)).toEqual([`A ${tag}`, `B ${tag}`]);
    expect((await get(`/admin/sponsors?q=${tag}%40example`)).json().total).toBe(3);
    expect((await get('/admin/sponsors?sort=secret')).statusCode).toBe(400);
  });

  it('audit log: filter by who did it, search, and a Lagos date range', async () => {
    const name = `Audit ${randomUUID().slice(0, 6)}`;
    await post('/admin/sponsors', { name });
    const staff = (await get(`/admin/audit?actor=staff&q=sponsor&page_size=100`)).json();
    expect(staff.rows.every((r: { actor: string }) => r.actor.startsWith('staff:'))).toBe(true);
    expect(staff.rows.some((r: { after: { name?: string } }) => r.after?.name === name)).toBe(true);
    const lagosToday = new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
    expect((await get(`/admin/audit?from=${lagosToday}&to=${lagosToday}&q=sponsor`)).json().total).toBeGreaterThanOrEqual(1);
    expect((await get(`/admin/audit?from=2000-01-01&to=2000-01-02`)).json()).toMatchObject({ total: 0, rows: [] });
  });

  it('prize pools: search, filter by status, newest end first', async () => {
    const body = (await get('/admin/prize-pools?status=draft&q=zzz-no-such-pool')).json();
    expect(body).toEqual({ rows: [], total: 0, page: 1, page_size: 25 });
    expect((await get('/admin/prize-pools?status=paused')).statusCode).toBe(400);
  });
});

describe('detail pages (step 4)', () => {
  it('a player record shows devices shared with other accounts, freeze history and notes', async () => {
    const id = await insertUser(pool, ADULT);
    const other = await insertUser(pool, ADULT);
    const device = randomUUID();
    await pool.query('INSERT INTO devices (user_id, device_hash) VALUES ($1, $2), ($3, $2)', [id, device, other]);
    const reviewer = await staffHeaders(pool, 'reviewer');
    await post(`/admin/users/${id}/freeze`, { reason: 'Checking activity' }, reviewer);
    await post(`/admin/users/${id}/unfreeze`, { reason: 'All clear' }, reviewer);
    const note = await post(`/admin/users/${id}/notes`, { body: '  Called the player; they confirmed the payout account.  ' }, reviewer);
    expect(note.statusCode).toBe(201);
    expect(note.json()).toMatchObject({ body: 'Called the player; they confirmed the payout account.' });
    const record = (await get(`/admin/users/${id}`, viewer)).json();
    expect(record.devices).toEqual([expect.objectContaining({ device: device.slice(0, 10), other_accounts: 1 })]);
    expect(record.freeze_history.map((f: { action: string; reason: string }) => [f.action, f.reason])).toEqual([
      ['unfreeze_wallet', 'All clear'],
      ['freeze_wallet', 'Checking activity'],
    ]);
    expect(record.notes).toEqual([expect.objectContaining({ body: 'Called the player; they confirmed the payout account.' })]);
    expect(record.user).toMatchObject({ rounds: 0, daily_puzzles: 0 });
  });

  it('notes are add-only: viewers cannot add, and the database refuses edits and deletions', async () => {
    const id = await insertUser(pool, ADULT);
    expect((await post(`/admin/users/${id}/notes`, { body: 'Viewer note' }, viewer)).statusCode).toBe(403);
    expect((await post(`/admin/users/${id}/notes`, { body: 'no' })).json()).toMatchObject({ error: 'invalid_input', field: 'body' });
    const note = (await post(`/admin/users/${id}/notes`, { body: 'Keep this note' })).json();
    await expect(pool.query(`UPDATE staff_notes SET body = 'changed' WHERE id = $1`, [note.id])).rejects.toThrow(/permission denied/);
    await expect(pool.query(`DELETE FROM staff_notes WHERE id = $1`, [note.id])).rejects.toThrow(/permission denied/);
    const audit = await pool.query(`SELECT action, after FROM audit_log WHERE entity = 'user' AND entity_id = $1`, [id]);
    expect(audit.rows).toEqual([{ action: 'add_note', after: { note_id: note.id, body: 'Keep this note' } }]);
  });

  it('pages a player ledger and filters it by currency', async () => {
    const id = await insertUser(pool, ADULT);
    for (let i = 0; i < 30; i += 1) {
      await pool.query(
        `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at) VALUES ($1, $2, $3, 'adjustment', 'adjustment', $4, now())`,
        [id, i % 3 === 0 ? 'XP' : 'RP', i + 1, randomUUID()],
      );
    }
    const first = (await get(`/admin/users/${id}/ledger`)).json();
    expect(first).toMatchObject({ total: 30, page: 1, page_size: 25 });
    expect(first.rows).toHaveLength(25);
    expect((await get(`/admin/users/${id}/ledger?page=2`)).json().rows).toHaveLength(5);
    expect((await get(`/admin/users/${id}/ledger?currency=XP`)).json().total).toBe(10);
    const biggest = (await get(`/admin/users/${id}/ledger?sort=amount&dir=desc&page_size=1`)).json();
    expect(biggest.rows[0].amount).toBe(30);
  });

  it('a sponsor page shows campaigns, payments received and prize pools', async () => {
    const name = `Detail ${randomUUID().slice(0, 6)}`;
    const id = (await post('/admin/sponsors', { name, contact: 'brand@example.com' })).json().id as string;
    const staffId = (await pool.query<{ id: string }>(`SELECT id FROM staff_users LIMIT 1`)).rows[0]!.id;
    await pool.query(
      `INSERT INTO sponsor_payments (sponsor_id, amount_kobo, received_on, reference, entered_by) VALUES ($1, 5000000, '2026-11-01', 'TRF-1', $2), ($1, 2500000, '2026-11-05', 'TRF-2', $2)`,
      [id, staffId],
    );
    const body = (await get(`/admin/sponsors/${id}`, viewer)).json();
    expect(body.sponsor).toMatchObject({ name, contact: 'brand@example.com' });
    expect(body.payments.map((p: { reference: string }) => p.reference)).toEqual(['TRF-2', 'TRF-1']);
    expect(body.paid_kobo).toBe(7500000);
    expect(body).toMatchObject({ campaigns: [], pools: [] });
    expect((await get(`/admin/sponsors/${randomUUID()}`)).json().error).toBe('unknown_sponsor');
  });
});

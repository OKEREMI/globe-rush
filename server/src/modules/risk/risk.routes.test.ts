import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, appPool, insertUser } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { credit, getBalance } from '../ledger/ledger.service.js';
import { raiseFlag } from './risk.service.js';

// The console's risk review (M6 step 5). Country code QW is used only here.
const COUNTRY = 'QW';
let pool: pg.Pool;
let app: FastifyInstance;
let viewer: Record<string, string>;
let reviewer: Record<string, string>;
let admin: Record<string, string>;

beforeAll(async () => {
  pool = appPool();
  app = buildApp({
    checks: { postgres: async () => {}, redis: async () => {} },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, phoneHashKey: randomBytes(32) },
  });
  await publishConfig(pool, { country: COUNTRY, config: (await getLiveConfig(pool, 'NG'))!.config, actor: 'test' });
  viewer = await staffHeaders(pool, 'viewer');
  reviewer = await staffHeaders(pool, 'reviewer');
  admin = await staffHeaders(pool, 'admin');
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

async function pausedPlayerWithWithheld(amount = 80) {
  const userId = await insertUser(pool, ADULT);
  await pool.query('UPDATE users SET country = $2 WHERE id = $1', [userId, COUNTRY]);
  await raiseFlag(pool, { userId, signal: 'device_farm', reasons: ['5 accounts sign in on the same device.'] });
  await raiseFlag(pool, { userId, signal: 'robotic_timing', reasons: ['Answer times hardly vary.'] });
  await credit(pool, { userId, currency: 'RP', amount, reason: 'round', refType: 'round', refId: randomUUID(), policy: { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' } });
  return userId;
}

const get = (url: string, headers = viewer) => app.inject({ method: 'GET', url, headers });
const post = (url: string, payload: object, headers = reviewer) => app.inject({ method: 'POST', url, headers, payload });

describe('risk review', () => {
  it('lists flagged players, highest score first, with their signals and withheld RP', async () => {
    const userId = await pausedPlayerWithWithheld();
    const queue = (await get(`/admin/risk?q=${userId.slice(0, 8)}`)).json();
    expect(queue.rows[0]).toMatchObject({ id: userId, risk_score: 80, risk_state: 'pause', open_flags: 2, withheld_rp: 80 });
    expect([...queue.rows[0].signals].sort()).toEqual(['device_farm', 'robotic_timing']);
    const paused = (await get('/admin/risk?state=pause&page_size=100')).json();
    expect(paused.rows.every((r: { risk_state: string }) => r.risk_state === 'pause')).toBe(true);
  });

  it('the player page shows how the score was built, the reasons and the thresholds', async () => {
    const userId = await pausedPlayerWithWithheld();
    const details = (await get(`/admin/users/${userId}/risk`)).json();
    expect(details).toMatchObject({ score: 80, state: 'pause', thresholds: { hold: 40, pause: 70 }, withheld_pending_rp: 80 });
    expect(details.parts.map((p: { signal: string; weight: number }) => [p.signal, p.weight])).toEqual([['device_farm', 45], ['robotic_timing', 35]]);
    expect(details.flags.map((f: { reasons: string[] }) => f.reasons[0]).sort()).toEqual(['5 accounts sign in on the same device.', 'Answer times hardly vary.']);
  });

  it('a reviewer clears a false positive: flags resolved, withheld RP credited once; viewers cannot', async () => {
    const userId = await pausedPlayerWithWithheld(120);
    expect((await post(`/admin/users/${userId}/risk/clear`, { reason: 'Family on one phone' }, viewer)).statusCode).toBe(403);
    expect((await post(`/admin/users/${userId}/risk/clear`, { reason: 'no' })).json()).toMatchObject({ error: 'invalid_input', field: 'reason' });
    const response = await post(`/admin/users/${userId}/risk/clear`, { reason: 'Checked: a family on one phone.' });
    // If this ever fails again (seen once in 16 full runs, never alone), say exactly what came back.
    const cleared = response.json();
    expect(cleared, `status ${response.statusCode}: ${response.body}`).toMatchObject({ flags_resolved: 2, withheld_credited_rp: 120, state: 'ok' });
    const balance = await getBalance(pool, userId, 'RP');
    expect(balance, JSON.stringify({ cleared, balance })).toEqual({ available: 0, pending: 120 });
  });

  it('only an admin can drop withheld RP, with a reason; it never reaches the ledger', async () => {
    const userId = await pausedPlayerWithWithheld(60);
    expect((await post(`/admin/users/${userId}/risk/drop-withheld`, { reason: 'Confirmed device farm.' })).statusCode).toBe(403);
    expect((await post(`/admin/users/${userId}/risk/drop-withheld`, { reason: 'Confirmed device farm.' }, admin)).json()).toEqual({ dropped: 1, rp: 60 });
    expect(await getBalance(pool, userId, 'RP')).toEqual({ available: 0, pending: 0 });
    const audit = await pool.query(`SELECT action FROM audit_log WHERE entity = 'user' AND entity_id = $1`, [userId]);
    expect(audit.rows.map((r) => r.action)).toContain('risk_drop_withheld');
  });
});

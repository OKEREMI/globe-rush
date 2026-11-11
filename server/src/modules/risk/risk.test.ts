import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { ADULT, appPool, insertUser } from '../../test/db.js';
import { getLiveConfig, InvalidConfigError, publishConfig } from '../config/config.service.js';
import type { CountryConfig } from '../config/config.schema.js';
import { credit, getBalance } from '../ledger/ledger.service.js';
import { clearPlayer, dropWithheld, playerReview, raiseFlag, recalculateRisk, riskDetails, scoreFlags } from './risk.service.js';

// Risk score (M6 step 1). Country code QR is used only here.
const COUNTRY = 'QR';
let pool: pg.Pool;
let config: CountryConfig;
const reviewer = { id: randomUUID(), email: 'review@test.globerush' };
const policy = { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' };

beforeAll(async () => {
  pool = appPool();
  config = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, { country: COUNTRY, config, actor: 'test' });
});

afterAll(async () => {
  await pool.end();
});

async function player() {
  const id = await insertUser(pool, ADULT);
  await pool.query('UPDATE users SET country = $2 WHERE id = $1', [id, COUNTRY]);
  return id;
}

const rp = (userId: string, amount: number, reason: 'round' | 'prize_award' | 'adjustment' | 'referral' = 'round', ref = randomUUID()) =>
  credit(pool, { userId, currency: 'RP', amount, reason, refType: reason === 'prize_award' ? 'prize_award' : reason, refId: ref, policy });

describe('the score', () => {
  it('adds each kind of signal once, from the weights in config, up to 100', () => {
    const risk = config.risk;
    expect(scoreFlags(risk, []).state).toBe('ok');
    const one = scoreFlags(risk, ['multiple_accounts_on_device', 'multiple_accounts_on_device']);
    expect(one).toMatchObject({ score: 15, state: 'ok' });
    expect(scoreFlags(risk, ['impossible_streak'])).toMatchObject({ score: 45, state: 'hold' });
    expect(scoreFlags(risk, ['impossible_streak', 'robotic_timing'])).toMatchObject({ score: 80, state: 'pause' });
    expect(scoreFlags(risk, ['device_farm', 'referral_ring', 'impossible_streak'])).toMatchObject({ score: 100, state: 'pause' });
    expect(scoreFlags(risk, ['something_new']).score).toBe(risk.weights.default);
  });

  it('network signals add at most the cap and never hold or pause anyone alone (carrier NAT)', () => {
    const heavy = { ...config.risk, weights: { ...config.risk.weights, shared_network: 100, network_signup_burst: 100 } };
    const alone = scoreFlags(heavy, ['shared_network', 'network_signup_burst', 'shared_network']);
    expect(alone).toMatchObject({ score: heavy.network_cap, state: 'ok', strong: 0 });
    // With one other signal they can add a little, but only up to the cap.
    const together = scoreFlags(heavy, ['shared_network', 'network_signup_burst', 'ad_reward_burst']);
    expect(together).toMatchObject({ strong: 30, network: heavy.network_cap, score: 30 + heavy.network_cap, state: 'hold' });
  });

  it('config refuses settings that would let network signals act alone, or pause before hold', async () => {
    await expect(publishConfig(pool, { country: 'QQ', config: { ...config, risk: { ...config.risk, network_cap: 40 } }, actor: 'test' })).rejects.toThrow(InvalidConfigError);
    await expect(publishConfig(pool, { country: 'QQ', config: { ...config, risk: { ...config.risk, pause_score: 30 } }, actor: 'test' })).rejects.toThrow(InvalidConfigError);
  });

  it('a flood of network flags on a real player changes nothing they can feel', async () => {
    const userId = await player();
    for (let i = 0; i < 10; i += 1) await raiseFlag(pool, { userId, signal: i % 2 ? 'shared_network' : 'network_signup_burst', reasons: ['Shares a busy mobile network address.'] });
    const user = await pool.query('SELECT risk_score, risk_state FROM users WHERE id = $1', [userId]);
    expect(user.rows[0]).toEqual({ risk_score: config.risk.network_cap, risk_state: 'ok' });
    expect((await rp(userId, 20)).outcome).toBe('credited');
  });

  it('raising and clearing flags updates the saved score, with a history of why', async () => {
    const userId = await player();
    await raiseFlag(pool, { userId, signal: 'impossible_streak', reasons: ['Scores far above their history.'] });
    const details = await riskDetails(pool, userId);
    expect(details).toMatchObject({ score: 45, state: 'hold', thresholds: { hold: 40, pause: 70 } });
    expect(details.flags[0].reasons).toEqual(['Scores far above their history.']);
    expect(details.changes[0]).toMatchObject({ old_state: 'ok', new_state: 'hold', trigger: 'flag:impossible_streak' });
    expect((await recalculateRisk(pool, userId, 'again')).changed).toBe(false);
  });
});

describe('holding back RP (never in the ledger)', () => {
  it('a paused player keeps playing: XP is credited, RP is withheld', async () => {
    const userId = await player();
    await raiseFlag(pool, { userId, signal: 'device_farm', reasons: ['12 accounts on one device.'] });
    await raiseFlag(pool, { userId, signal: 'robotic_timing', reasons: ['Answer gaps too even.'] });
    const ref = randomUUID();
    expect(await rp(userId, 40, 'round', ref)).toMatchObject({ outcome: 'withheld', amount: 40 });
    expect(await rp(userId, 40, 'round', ref)).toEqual({ outcome: 'duplicate' });
    const xp = await credit(pool, { userId, currency: 'XP', amount: 30, reason: 'round', refType: 'round', refId: ref, policy });
    expect(xp.outcome).toBe('credited');
    expect(await getBalance(pool, userId, 'RP')).toEqual({ available: 0, pending: 0 });
    const ledger = await pool.query(`SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1 AND currency = 'RP'`, [userId]);
    expect(ledger.rows[0].n).toBe(0);
  });

  it('withheld RP counts toward the daily cap', async () => {
    const userId = await player();
    await raiseFlag(pool, { userId, signal: 'device_farm', reasons: ['x'] });
    await raiseFlag(pool, { userId, signal: 'referral_ring', reasons: ['x'] });
    expect(await rp(userId, 250)).toMatchObject({ outcome: 'withheld', amount: 250 });
    expect(await rp(userId, 100)).toMatchObject({ outcome: 'withheld', amount: 50 });
    expect(await rp(userId, 10)).toEqual({ outcome: 'capped' });
  });

  it('on hold, only prizes wait; staff corrections are never held back', async () => {
    const userId = await player();
    await raiseFlag(pool, { userId, signal: 'impossible_streak', reasons: ['x'] });
    expect((await rp(userId, 20)).outcome).toBe('credited');
    expect((await rp(userId, 500, 'prize_award')).outcome).toBe('withheld');
    await raiseFlag(pool, { userId, signal: 'device_farm', reasons: ['x'] });
    expect((await rp(userId, 100, 'adjustment')).outcome).toBe('credited');
  });

  it('the player sees only that something is being reviewed, never why', async () => {
    const userId = await player();
    await raiseFlag(pool, { userId, signal: 'impossible_streak', reasons: ['Scores far above their history.'] });
    await rp(userId, 500, 'prize_award');
    const seen = await playerReview(pool, userId);
    expect(seen).toEqual({ under_review: true, on_hold_rp: 500 });
    expect(JSON.stringify(seen)).not.toMatch(/streak|cheat|flag|reason/i);
  });
});

describe('a person decides (false positives)', () => {
  it('clearing resolves every flag and credits the withheld RP once, under its original reference', async () => {
    const userId = await player();
    await raiseFlag(pool, { userId, signal: 'device_farm', reasons: ['x'] });
    await raiseFlag(pool, { userId, signal: 'robotic_timing', reasons: ['x'] });
    const ref = randomUUID();
    await rp(userId, 40, 'round', ref);
    await rp(userId, 500, 'prize_award');
    const cleared = await clearPlayer(pool, { userId, reviewer, reason: 'Checked: a family sharing one phone.' });
    expect(cleared).toMatchObject({ flags_resolved: 2, withheld_credited_rp: 540, score: 0, state: 'ok' });
    expect(await getBalance(pool, userId, 'RP')).toEqual({ available: 0, pending: 540 });
    const entry = await pool.query(`SELECT amount::int AS amount FROM ledger_entries WHERE user_id = $1 AND reason = 'round' AND ref_id = $2`, [userId, ref]);
    expect(entry.rows).toEqual([{ amount: 40 }]);
    expect((await clearPlayer(pool, { userId, reviewer, reason: 'Second look, nothing more.' })).withheld_credited_rp).toBe(0);
    expect(await rp(userId, 40, 'round', ref)).toEqual({ outcome: 'duplicate' });
    const audit = await pool.query(`SELECT actor, after FROM audit_log WHERE entity = 'user' AND entity_id = $1 AND action = 'risk_clear' ORDER BY at`, [userId]);
    expect(audit.rows[0]).toMatchObject({ actor: 'staff:review@test.globerush', after: { reason: 'Checked: a family sharing one phone.', withheld_credited_rp: 540 } });
  });

  it('dropping withheld RP needs a reason and never touches the ledger', async () => {
    const userId = await player();
    await raiseFlag(pool, { userId, signal: 'device_farm', reasons: ['x'] });
    await raiseFlag(pool, { userId, signal: 'referral_ring', reasons: ['x'] });
    await rp(userId, 60);
    await expect(dropWithheld(pool, { userId, reviewer, reason: 'no' })).rejects.toThrow();
    expect(await dropWithheld(pool, { userId, reviewer, reason: 'Confirmed device farm.' })).toEqual({ dropped: 1, rp: 60 });
    await clearPlayer(pool, { userId, reviewer, reason: 'Flags reviewed after the drop.' });
    expect(await getBalance(pool, userId, 'RP')).toEqual({ available: 0, pending: 0 });
  });

  it('nothing ever bans or freezes a player automatically', async () => {
    const userId = await player();
    for (const signal of ['device_farm', 'referral_ring', 'impossible_streak', 'robotic_timing']) await raiseFlag(pool, { userId, signal, reasons: ['x'] });
    const user = await pool.query('SELECT status, wallet_frozen_at, risk_state FROM users WHERE id = $1', [userId]);
    expect(user.rows[0]).toEqual({ status: 'active', wallet_frozen_at: null, risk_state: 'pause' });
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { ADULT, appPool, insertUser, ownerPool } from '../../test/db.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import type { CountryConfig } from '../config/config.schema.js';
import { credit } from '../ledger/ledger.service.js';
import { checkAdBurst, checkDeviceFarm, checkPayoutClaimedByMany, checkReferralRing } from './account-checks.js';
import { checkNetwork, neighbourhood, pruneNetwork, recordNetwork } from './network.js';
import { raiseFlag } from './risk.service.js';

// Account checks (M6 step 3). Country code QK is used only here.
const COUNTRY = 'QK';
const key = randomBytes(32);
let pool: pg.Pool;
let config: CountryConfig;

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

const flagsOf = async (userId: string) =>
  (await pool.query<{ signal: string; reasons: string[] }>(`SELECT signal, reasons FROM risk_flags WHERE user_id = $1 AND resolved_at IS NULL ORDER BY created_at`, [userId])).rows;
const stateOf = async (userId: string) => (await pool.query('SELECT risk_score, risk_state FROM users WHERE id = $1', [userId])).rows[0];
const checks = () => config.risk.accounts;

describe('device farm', () => {
  it('flags every account once 4 or more share a device, with the count in plain words', async () => {
    const device = randomUUID();
    const ids = [await player(), await player(), await player()];
    for (const id of ids) await pool.query('INSERT INTO devices (user_id, device_hash) VALUES ($1, $2)', [id, device]);
    expect(await checkDeviceFarm(pool, device, checks())).toEqual([]);
    const fourth = await player();
    await pool.query('INSERT INTO devices (user_id, device_hash) VALUES ($1, $2)', [fourth, device]);
    expect((await checkDeviceFarm(pool, device, checks())).sort()).toEqual([...ids, fourth].sort());
    expect(await flagsOf(fourth)).toEqual([{ signal: 'device_farm', reasons: ['4 accounts sign in on the same device.'] }]);
    expect(await stateOf(fourth)).toEqual({ risk_score: 45, risk_state: 'hold' });
    await checkDeviceFarm(pool, device, checks());
    expect((await flagsOf(fourth)).length).toBe(1); // once per open problem
  });
});

describe('payout account claimed by many', () => {
  it('flags the holder once 3 other players have tried to add the same account', async () => {
    const holder = await player();
    const hash = randomBytes(32).toString('base64url');
    for (let i = 0; i < 3; i += 1) {
      const other = await player();
      await raiseFlag(pool, { userId: other, signal: 'shared_payout_destination', reasons: ['x'], details: { method: 'bank', destination: hash.slice(0, 16) } });
      expect(await checkPayoutClaimedByMany(pool, holder, hash, checks())).toBe(i === 2);
    }
    expect(await flagsOf(holder)).toEqual([{ signal: 'shared_payout_destination', reasons: ["3 other players tried to add this player's payout account."] }]);
  });
});

describe('ad-reward bursts', () => {
  async function verifiedAd(userId: string, at: Date) {
    await pool.query(
      `INSERT INTO ad_views (user_id, token, network, reward_type, reward_id, status, local_day, expires_at, verified_at)
       VALUES ($1, $2, 'admob', 'boost', 'hint', 'verified', CURRENT_DATE, now() + interval '1 hour', $3)`,
      [userId, randomUUID(), at],
    );
  }

  it('normal pacing raises nothing', async () => {
    const userId = await player();
    const now = Date.now();
    for (let i = 0; i < 4; i += 1) await verifiedAd(userId, new Date(now - i * 120_000));
    expect(await checkAdBurst(pool, userId, now)).toBe(false);
  });

  it('6 rewards in 10 minutes, or two rewards seconds apart, raise a flag for review', async () => {
    const many = await player();
    const now = Date.now();
    for (let i = 0; i < 6; i += 1) await verifiedAd(many, new Date(now - i * 60_000));
    expect(await checkAdBurst(pool, many, now)).toBe(true);
    expect((await flagsOf(many))[0]!.reasons).toEqual(['6 rewarded videos in 10 minutes.']);
    const fast = await player();
    await verifiedAd(fast, new Date(now - 5000));
    await verifiedAd(fast, new Date(now - 1000));
    expect(await checkAdBurst(pool, fast, now)).toBe(true);
    expect((await flagsOf(fast))[0]!.reasons[0]).toMatch(/^Two rewards 4 seconds apart/);
    expect(await stateOf(fast)).toEqual({ risk_score: 30, risk_state: 'ok' }); // alone it doesn't hold
  });
});

describe('referral rings', () => {
  async function invite(referrer: string, friend: string) {
    await pool.query(`INSERT INTO referrals (referrer_id, referred_id, source, status) VALUES ($1, $2, 'code', 'joined')`, [referrer, friend]);
  }

  it('flags the inviter and the friends when 3 friends share devices with each other', async () => {
    const referrer = await player();
    const friends = [await player(), await player(), await player()];
    const device = randomUUID();
    for (const friend of friends) {
      await invite(referrer, friend);
      await pool.query('INSERT INTO devices (user_id, device_hash) VALUES ($1, $2)', [friend, device]);
    }
    expect((await checkReferralRing(pool, referrer, checks())).sort()).toEqual([...friends].sort());
    expect((await flagsOf(referrer)).map((f) => f.signal)).toEqual(['referral_ring']);
    expect((await flagsOf(friends[0]!))[0]!.reasons).toEqual(['3 friends invited by the same player share devices or payout accounts with each other.']);
  });

  it('friends on their own devices are fine, even behind the same network address', async () => {
    const referrer = await player();
    const ip = '102.89.1.50';
    for (let i = 0; i < 4; i += 1) {
      const friend = await player();
      await invite(referrer, friend);
      await pool.query('INSERT INTO devices (user_id, device_hash) VALUES ($1, $2)', [friend, randomUUID()]);
      await recordNetwork(pool, key, { userId: friend, ip, event: 'sign_up' });
    }
    expect(await checkReferralRing(pool, referrer, checks())).toEqual([]);
    expect(await flagsOf(referrer)).toEqual([]);
  });
});

describe('network records (weak signals only)', () => {
  it('keep only keyed hashes of the address and its neighbourhood', async () => {
    expect(neighbourhood('102.89.34.17')).toBe('102.89.34');
    expect(neighbourhood('::ffff:102.89.34.17')).toBe('102.89.34');
    expect(neighbourhood('2c0f:f5c0:440:1e::12')).toBe('2c0f:f5c0:440');
    expect(neighbourhood('not an address')).toBeNull();
    const userId = await player();
    const seen = await recordNetwork(pool, key, { userId, ip: '102.89.34.17', event: 'sign_in' });
    const row = await pool.query('SELECT * FROM network_seen WHERE user_id = $1', [userId]);
    expect(JSON.stringify(row.rows)).not.toMatch(/102\.89/);
    expect(row.rows[0]).toMatchObject({ ip_hash: seen!.ipHash, net_hash: seen!.netHash, event: 'sign_in' });
  });

  it('carrier NAT: 20 real players behind one address are never held or paused, and keep earning', { timeout: 60_000 }, async () => {
    const ip = `105.112.${Math.floor(Math.random() * 250)}.9`;
    const ids: string[] = [];
    // 20 is well past both network thresholds (5 sign-ups an hour, 8 accounts a day).
    for (let i = 0; i < 20; i += 1) {
      const id = await player();
      ids.push(id);
      const seen = await recordNetwork(pool, key, { userId: id, ip, event: 'sign_up' });
      await checkNetwork(pool, { userId: id, ...seen!, event: 'sign_up' });
    }
    const signals = new Set((await pool.query<{ signal: string }>(`SELECT DISTINCT signal FROM risk_flags WHERE user_id = ANY($1)`, [ids])).rows.map((r) => r.signal));
    expect([...signals].sort()).toEqual(['network_signup_burst', 'shared_network']);
    const states = await pool.query(`SELECT DISTINCT risk_state, risk_score FROM users WHERE id = ANY($1)`, [ids]);
    expect(states.rows.every((r) => r.risk_state === 'ok' && r.risk_score <= config.risk.network_cap)).toBe(true);
    const earned = await credit(pool, { userId: ids[19]!, currency: 'RP', amount: 20, reason: 'round', refType: 'round', refId: randomUUID(), policy: { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' } });
    expect(earned.outcome).toBe('credited');
  });

  it('old records are deleted after the retention period; recent ones stay', async () => {
    const old = await player();
    const recent = await player();
    await recordNetwork(pool, key, { userId: old, ip: '10.1.2.3', event: 'sign_in' });
    await recordNetwork(pool, key, { userId: recent, ip: '10.1.2.4', event: 'sign_in' });
    const owner = ownerPool();
    await owner.query(`UPDATE network_seen SET seen_at = now() - interval '91 days' WHERE user_id = $1`, [old]);
    await owner.end();
    expect(await pruneNetwork(pool, 90)).toBeGreaterThanOrEqual(1);
    const left = await pool.query('SELECT user_id FROM network_seen WHERE user_id = ANY($1)', [[old, recent]]);
    expect(left.rows.map((r) => r.user_id)).toEqual([recent]);
  });
});

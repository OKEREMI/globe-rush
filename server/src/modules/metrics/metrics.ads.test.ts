import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { ADULT, appPool, insertUser } from '../../test/db.js';
import { rewardedViewsByDay } from './metrics.ads.js';

// Rewarded videos on the Metrics page (M7b step 6). Country code QA is used only here.
const COUNTRY = 'QA';
let pool: pg.Pool;

beforeAll(() => {
  pool = appPool();
});

afterAll(async () => {
  await pool.end();
});

async function view(userId: string, localDay: string, status: string) {
  await pool.query(
    `INSERT INTO ad_views (user_id, token, network, reward_type, reward_id, status, local_day, expires_at)
     VALUES ($1, $2, 'admob', 'boost', 'hint', $3, $4, now() + interval '1 hour')`,
    [userId, randomUUID(), status, localDay],
  );
}

describe('rewarded videos per day', () => {
  it('counts only verified views, on their local day, for the country', async () => {
    const userId = await insertUser(pool, ADULT);
    await pool.query('UPDATE users SET country = $2 WHERE id = $1', [userId, COUNTRY]);
    await view(userId, '2025-12-02', 'verified');
    await view(userId, '2025-12-02', 'verified');
    await view(userId, '2025-12-02', 'rejected');
    await view(userId, '2025-12-03', 'issued');
    const counts = await rewardedViewsByDay(pool, COUNTRY, '2025-12-01', '2025-12-31');
    expect(Object.fromEntries(counts)).toEqual({ '2025-12-02': 2 });
  });
});

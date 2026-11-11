import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { appPool, ADULT, insertUser } from '../../test/db.js';
import { raiseFlag } from '../../modules/risk/risk.service.js';
import { NotAvailableVerifier } from './integrity.provider.js';

const pool = appPool();
afterAll(async () => {
  await pool.end();
});

describe('integrity verifier', () => {
  it('the dev verifier always answers "not available"', async () => {
    expect(await new NotAvailableVerifier().verify(undefined)).toEqual({ verdict: 'not_available', reasons: [] });
    expect(await new NotAvailableVerifier().verify('any-token')).toEqual({ verdict: 'not_available', reasons: [] });
  });

  it('a real failed check would add 45 (a hold), for a person to review', async () => {
    const userId = await insertUser(pool, ADULT);
    const score = await raiseFlag(pool, { userId, signal: 'integrity_failed', reasons: [`The device integrity check failed: emulator (${randomUUID().slice(0, 4)}).`] });
    expect(score).toMatchObject({ score: 45, state: 'hold' });
  });
});

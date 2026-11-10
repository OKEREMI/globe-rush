import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { ADULT, NOT_YET_ADULT, appPool, insertUser, ownerPool } from '../../test/db.js';

let app: pg.Pool;
let owner: pg.Pool;

beforeAll(() => {
  app = appPool();
  owner = ownerPool();
});

afterAll(async () => {
  await app.end();
  await owner.end();
});

interface Row {
  currency?: string;
  reason?: string;
  refType?: string;
}

function insertRow(pool: pg.Pool, userId: string, row: Row = {}) {
  return pool.query<{ id: string }>(
    `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
     VALUES ($1, $2, 10, $3, $4, $5, now()) RETURNING id`,
    [userId, row.currency ?? 'RP', row.reason ?? 'round', row.refType ?? 'round', randomUUID()],
  );
}

async function insertedId(pool: pg.Pool, userId: string): Promise<string> {
  return (await insertRow(pool, userId)).rows[0]!.id;
}

describe('ledger database guards', () => {
  it('denies UPDATE and DELETE to the API role', async () => {
    const id = await insertedId(app, await insertUser(app, ADULT));
    await expect(app.query('UPDATE ledger_entries SET amount = 1 WHERE id = $1', [id]))
      .rejects.toThrow('permission denied');
    await expect(app.query('DELETE FROM ledger_entries WHERE id = $1', [id]))
      .rejects.toThrow('permission denied');
  });

  it('blocks UPDATE, DELETE and TRUNCATE even for the database owner', async () => {
    const id = await insertedId(owner, await insertUser(owner, ADULT));
    await expect(owner.query('UPDATE ledger_entries SET amount = 1 WHERE id = $1', [id]))
      .rejects.toThrow('append-only');
    await expect(owner.query('DELETE FROM ledger_entries WHERE id = $1', [id]))
      .rejects.toThrow('append-only');
    // TRUNCATE needs a lock on every table that references the ledger, so it
    // can clash with other test files writing withdrawals at the same moment.
    // Retry a lock clash; the refusal itself must always be "append-only".
    let message = '';
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        await owner.query('TRUNCATE ledger_entries CASCADE');
        message = 'truncate succeeded';
        break;
      } catch (error) {
        message = (error as Error).message;
        if (!/deadlock|lock timeout/i.test(message)) break;
      }
    }
    expect(message).toContain('append-only');
  });

  it.each([
    { reason: 'ad_view' },
    { refType: 'ad_view' },
  ])('rejects an ad-view link: %o', async (row) => {
    const userId = await insertUser(app, ADULT);
    await expect(insertRow(app, userId, row)).rejects.toThrow('check constraint');
  });

  it.each([
    ['never set an age', null],
    ['not yet adult', NOT_YET_ADULT],
  ])('rejects RP for a user who has %s', async (_label, adultFrom) => {
    const userId = await insertUser(app, adultFrom);
    await expect(insertRow(app, userId)).rejects.toThrow('non-adult');
  });

  it('allows XP for a user who is not an adult', async () => {
    const userId = await insertUser(app, NOT_YET_ADULT);
    await expect(insertRow(app, userId, { currency: 'XP' })).resolves.toBeDefined();
  });

  it('rejects a reversal row that points at nothing', async () => {
    const userId = await insertUser(app, ADULT);
    await expect(insertRow(app, userId, { reason: 'reversal', refType: 'ledger_entry' }))
      .rejects.toThrow('check constraint');
  });
});

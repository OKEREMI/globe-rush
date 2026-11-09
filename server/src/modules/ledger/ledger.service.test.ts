import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { ADULT, NOT_YET_ADULT, appPool, insertUser, ownerPool } from '../../test/db.js';
import {
  CapDecisionPendingError,
  LedgerRejectedError,
  credit,
  debitRp,
  getBalance,
  readBalance,
  reverseEntry,
  type CreditInput,
  type CreditPolicy,
} from './ledger.service.js';

const policy: CreditPolicy = {
  dailyRpCap: 300,
  reviewWindowHours: 24,
  timezone: 'Africa/Lagos',
};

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

function rp(userId: string, amount: number, extra: Partial<CreditInput> = {}): CreditInput {
  return {
    userId,
    currency: 'RP',
    amount,
    reason: 'round',
    refType: 'round',
    refId: randomUUID(),
    policy,
    ...extra,
  };
}

const adult = () => insertUser(app, ADULT);

/** Writes a directly available RP row so tests can spend without waiting. */
async function seedAvailable(userId: string, amount: number): Promise<void> {
  await owner.query(
    `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
     VALUES ($1, 'RP', $2, 'prize_award', 'prize_award', $3, now() - interval '1 hour')`,
    [userId, amount, randomUUID()],
  );
}

async function seedCappedRowAt(userId: string, amount: number, createdAtSql: string) {
  await owner.query(
    `INSERT INTO ledger_entries
       (user_id, currency, amount, reason, ref_type, ref_id, available_at, created_at)
     VALUES ($1, 'RP', $2, 'round', 'round', $3, now(), ${createdAtSql})`,
    [userId, amount, randomUUID()],
  );
}

const LAGOS_DAY_START = `(date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')`;

describe('credit', () => {
  it('keeps new RP pending for the review window', async () => {
    const userId = await adult();
    expect(await credit(app, rp(userId, 50))).toMatchObject({ outcome: 'credited', amount: 50 });
    expect(await getBalance(app, userId, 'RP')).toEqual({ available: 0, pending: 50 });

    const row = await app.query<{ hours: string }>(
      `SELECT EXTRACT(EPOCH FROM available_at - created_at) / 3600 AS hours
       FROM ledger_entries WHERE user_id = $1`,
      [userId],
    );
    expect(Number(row.rows[0]!.hours)).toBe(24);
  });

  it('counts RP as available once available_at has passed, with no row changed', async () => {
    const userId = await adult();
    await seedAvailable(userId, 70);
    expect(await getBalance(app, userId, 'RP')).toEqual({ available: 70, pending: 0 });
  });

  it('makes XP available at once', async () => {
    const userId = await adult();
    await credit(app, rp(userId, 40, { currency: 'XP' }));
    expect(await getBalance(app, userId, 'XP')).toEqual({ available: 40, pending: 0 });
  });

  it('never credits the same reference twice', async () => {
    const userId = await adult();
    const input = rp(userId, 50);
    await credit(app, input);
    expect(await credit(app, input)).toEqual({ outcome: 'duplicate' });
    expect((await getBalance(app, userId, 'RP')).pending).toBe(50);
  });

  it('never double-credits under concurrent requests', async () => {
    const userId = await adult();
    const input = rp(userId, 50);
    const results = await Promise.all(Array.from({ length: 8 }, () => credit(app, input)));
    expect(results.filter((r) => r.outcome === 'credited')).toHaveLength(1);
    expect((await getBalance(app, userId, 'RP')).pending).toBe(50);
  });

  it('cannot exceed the cap under concurrent requests', async () => {
    const userId = await adult();
    await Promise.all(Array.from({ length: 10 }, () => credit(app, rp(userId, 100))));
    expect((await getBalance(app, userId, 'RP')).pending).toBe(300);
  });

  it.each(['round', 'streak', 'challenge'] as const)(
    'pays %s up to the cap and drops the rest',
    async (reason) => {
      const userId = await adult();
      await credit(app, rp(userId, 280));
      const result = await credit(app, rp(userId, 50, { reason, refType: reason }));
      expect(result).toMatchObject({ outcome: 'credited', amount: 20 });
      expect((await getBalance(app, userId, 'RP')).pending).toBe(300);
    },
  );

  it('reports capped and writes no row when the cap is already full', async () => {
    const userId = await adult();
    await credit(app, rp(userId, 300));
    expect(await credit(app, rp(userId, 10))).toEqual({ outcome: 'capped' });
    expect((await getBalance(app, userId, 'RP')).pending).toBe(300);
  });

  it.each(['offer', 'sponsor_view'] as const)(
    'fails loudly and writes nothing for an over-cap %s',
    async (reason) => {
      const userId = await adult();
      await credit(app, rp(userId, 290));
      await expect(credit(app, rp(userId, 50, { reason, refType: reason })))
        .rejects.toBeInstanceOf(CapDecisionPendingError);
      expect((await getBalance(app, userId, 'RP')).pending).toBe(290);
    },
  );

  it('counts an offer within the cap toward the daily total', async () => {
    const userId = await adult();
    await credit(app, rp(userId, 250, { reason: 'offer', refType: 'offer' }));
    expect(await credit(app, rp(userId, 100))).toMatchObject({ amount: 50 });
  });

  it('does not apply the cap to prize awards', async () => {
    const userId = await adult();
    await credit(app, rp(userId, 300));
    const result = await credit(
      app,
      rp(userId, 500, { reason: 'prize_award', refType: 'prize_award' }),
    );
    expect(result).toMatchObject({ outcome: 'credited', amount: 500 });
  });

  it('resets the cap at Lagos midnight', async () => {
    const userId = await adult();
    await seedCappedRowAt(userId, 300, `${LAGOS_DAY_START} - interval '1 second'`);
    expect(await credit(app, rp(userId, 10))).toMatchObject({ amount: 10 });

    const other = await adult();
    await seedCappedRowAt(other, 300, LAGOS_DAY_START);
    expect(await credit(app, rp(other, 10))).toEqual({ outcome: 'capped' });
  });

  it.each(['frozen', 'banned', 'deleted'])('refuses RP while status is %s', async (status) => {
    const userId = await adult();
    await app.query('UPDATE users SET status = $1 WHERE id = $2', [status, userId]);
    await expect(credit(app, rp(userId, 10))).rejects.toBeInstanceOf(LedgerRejectedError);
  });

  it('writes no RP for an under-18 user', async () => {
    const userId = await insertUser(app, NOT_YET_ADULT);
    await expect(credit(app, rp(userId, 10))).rejects.toThrow('non-adult');
    expect(await getBalance(app, userId, 'RP')).toEqual({ available: 0, pending: 0 });
  });

  it.each([0, -5, 1.5])('rejects the invalid amount %s', (amount) => {
    expect(() => credit(app, rp(randomUUID(), amount))).toThrow(LedgerRejectedError);
  });
});

describe('debitRp', () => {
  const debit = (userId: string, amount: number, refId = randomUUID()) =>
    debitRp(app, { userId, amount, reason: 'withdrawal', refType: 'withdrawal', refId });

  it('lowers the available balance at once', async () => {
    const userId = await adult();
    await seedAvailable(userId, 100);
    expect(await debit(userId, 60)).toMatchObject({ outcome: 'debited' });
    expect(await getBalance(app, userId, 'RP')).toEqual({ available: 40, pending: 0 });
  });

  it('cannot spend pending RP', async () => {
    const userId = await adult();
    await credit(app, rp(userId, 100));
    expect(await debit(userId, 10)).toEqual({ outcome: 'insufficient' });
  });

  it('cannot spend the same RP twice under concurrent requests', async () => {
    const userId = await adult();
    await seedAvailable(userId, 100);
    const results = await Promise.all(Array.from({ length: 8 }, () => debit(userId, 100)));
    expect(results.filter((r) => r.outcome === 'debited')).toHaveLength(1);
    expect((await getBalance(app, userId, 'RP')).available).toBe(0);
  });

  it('sees a debit committed after this transaction began', async () => {
    const userId = await adult();
    await seedAvailable(userId, 100);
    const olderTransaction = await app.connect();
    try {
      await olderTransaction.query('BEGIN');
      await olderTransaction.query('SELECT now()');
      expect(await debit(userId, 100)).toMatchObject({ outcome: 'debited' });
      expect((await readBalance(olderTransaction, userId, 'RP')).available).toBe(0);
    } finally {
      await olderTransaction.query('ROLLBACK');
      olderTransaction.release();
    }
  });

  it('never debits the same reference twice', async () => {
    const userId = await adult();
    await seedAvailable(userId, 100);
    const refId = randomUUID();
    await debit(userId, 30, refId);
    expect(await debit(userId, 30, refId)).toEqual({ outcome: 'duplicate' });
    expect((await getBalance(app, userId, 'RP')).available).toBe(70);
  });
});

describe('reverseEntry', () => {
  async function creditedEntry(userId: string): Promise<string> {
    const result = await credit(app, rp(userId, 50));
    if (result.outcome !== 'credited') throw new Error('expected a credit');
    return result.entryId;
  }

  it('cancels a credit with a new row and keeps the original', async () => {
    const userId = await adult();
    const entryId = await creditedEntry(userId);
    expect(await reverseEntry(app, entryId)).toMatchObject({ outcome: 'reversed' });
    expect(await getBalance(app, userId, 'RP')).toEqual({ available: 0, pending: 0 });

    const rows = await app.query('SELECT id FROM ledger_entries WHERE user_id = $1', [userId]);
    expect(rows.rowCount).toBe(2);
  });

  it('copies the original available_at, so a pending credit nets out while pending', async () => {
    const userId = await adult();
    const entryId = await creditedEntry(userId);
    await reverseEntry(app, entryId);
    const rows = await app.query(
      'SELECT DISTINCT available_at FROM ledger_entries WHERE user_id = $1',
      [userId],
    );
    expect(rows.rowCount).toBe(1);
  });

  it('never reverses the same entry twice', async () => {
    const userId = await adult();
    const entryId = await creditedEntry(userId);
    await reverseEntry(app, entryId);
    expect(await reverseEntry(app, entryId)).toEqual({ outcome: 'duplicate' });
    expect((await getBalance(app, userId, 'RP')).pending).toBe(0);
  });

  it('returns RP when a withdrawal debit is reversed', async () => {
    const userId = await adult();
    await seedAvailable(userId, 100);
    const debit = await debitRp(app, {
      userId,
      amount: 100,
      reason: 'withdrawal',
      refType: 'withdrawal',
      refId: randomUUID(),
    });
    if (debit.outcome !== 'debited') throw new Error('expected a debit');
    await reverseEntry(app, debit.entryId);
    expect((await getBalance(app, userId, 'RP')).available).toBe(100);
  });

  it('refuses to reverse a reversal', async () => {
    const userId = await adult();
    const reversal = await reverseEntry(app, await creditedEntry(userId));
    if (reversal.outcome !== 'reversed') throw new Error('expected a reversal');
    await expect(reverseEntry(app, reversal.entryId)).rejects.toBeInstanceOf(LedgerRejectedError);
  });
});

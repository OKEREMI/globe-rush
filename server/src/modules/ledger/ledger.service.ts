import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';

export type Currency = 'XP' | 'RP';

/** There is deliberately no ad-view reason (CLAUDE.md Rule 1). */
export type CreditReason =
  | 'round'
  | 'streak'
  | 'challenge'
  | 'prize_award'
  | 'sponsor_view'
  | 'offer'
  | 'referral'
  | 'adjustment';

export type DebitReason = 'withdrawal' | 'adjustment';

/** Values that come from the country's remote config. */
export interface CreditPolicy {
  dailyRpCap: number;
  reviewWindowHours: number;
  timezone: string;
}

export interface CreditInput {
  userId: string;
  currency: Currency;
  amount: number;
  reason: CreditReason;
  refType: string;
  refId: string;
  policy: CreditPolicy;
}

export type CreditResult =
  | { outcome: 'credited'; entryId: string; amount: number }
  /** Held back while the player is paused (or a prize while on hold): never in the ledger (M6). */
  | { outcome: 'withheld'; withheldId: string; amount: number }
  | { outcome: 'duplicate' }
  | { outcome: 'capped' };

export interface DebitInput {
  userId: string;
  amount: number;
  reason: DebitReason;
  refType: string;
  refId: string;
}

export type DebitResult =
  | { outcome: 'debited'; entryId: string }
  | { outcome: 'duplicate' }
  | { outcome: 'insufficient' };

export type ReversalResult = { outcome: 'reversed'; entryId: string } | { outcome: 'duplicate' };

export interface Balance {
  available: number;
  pending: number;
}

/** Thrown so the transaction rolls back and the credit is not lost silently. */
export class CapDecisionPendingError extends Error {
  constructor(reason: string) {
    super(`Over-cap handling for "${reason}" is undecided (C17)`);
  }
}

export class LedgerRejectedError extends Error {}

// Reasons that count toward the daily RP cap (CLAUDE.md, decision E5).
const CAPPED_REASONS: readonly string[] = [
  'round',
  'streak',
  'challenge',
  'offer',
  'sponsor_view',
];
// Only these are paid up to the cap with the rest dropped. Offers wait on C17.
const PARTIAL_AT_CAP_REASONS: readonly string[] = ['round', 'streak', 'challenge'];

function assertPositiveInteger(amount: number): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new LedgerRejectedError(`Amount must be a positive whole number, got: ${amount}`);
  }
}

async function lockUser(client: pg.PoolClient, userId: string): Promise<string> {
  return (await lockUserRisk(client, userId)).status;
}

async function lockUserRisk(client: pg.PoolClient, userId: string): Promise<{ status: string; risk_state: string }> {
  const result = await client.query<{ status: string; risk_state: string }>(
    'SELECT status, risk_state FROM users WHERE id = $1 FOR UPDATE',
    [userId],
  );
  const user = result.rows[0];
  if (!user) {
    throw new LedgerRejectedError(`Unknown user: ${userId}`);
  }
  return user;
}

/**
 * RP that waits for a person to review the player (M6): everything while
 * paused, and prizes while on hold. Staff corrections are never held back:
 * a person already decided them.
 */
function shouldWithhold(input: CreditInput, riskState: string): boolean {
  if (input.currency !== 'RP' || input.reason === 'adjustment') return false;
  return riskState === 'pause' || (riskState === 'hold' && input.reason === 'prize_award');
}

async function withheldExists(client: pg.PoolClient, input: CreditInput): Promise<boolean> {
  const result = await client.query(
    'SELECT 1 FROM withheld_credits WHERE reason = $1 AND ref_type = $2 AND ref_id = $3',
    [input.reason, input.refType, input.refId],
  );
  return result.rowCount !== 0;
}

async function entryExists(
  client: pg.PoolClient,
  key: { currency: Currency; reason: string; refType: string; refId: string },
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM ledger_entries
     WHERE currency = $1 AND reason = $2 AND ref_type = $3 AND ref_id = $4`,
    [key.currency, key.reason, key.refType, key.refId],
  );
  return result.rowCount !== 0;
}

async function capRemaining(client: pg.PoolClient, input: CreditInput): Promise<number> {
  const { userId, policy } = input;
  const result = await client.query<{ used: string }>(
    `SELECT COALESCE(SUM(amount), 0) AS used FROM (
       SELECT amount FROM ledger_entries
       WHERE user_id = $1 AND currency = 'RP' AND reason = ANY($2)
         AND created_at >= date_trunc('day', now() AT TIME ZONE $3) AT TIME ZONE $3
       UNION ALL
       -- RP held back today counts too, so a paused player can't build up more than the cap.
       SELECT amount FROM withheld_credits
       WHERE user_id = $1 AND status = 'pending' AND reason = ANY($2)
         AND created_at >= date_trunc('day', now() AT TIME ZONE $3) AT TIME ZONE $3
     ) today`,
    [userId, CAPPED_REASONS, policy.timezone],
  );
  return Math.max(0, policy.dailyRpCap - Number(result.rows[0]!.used));
}

/** Returns the amount to credit, or null when the cap leaves nothing. */
async function applyCap(client: pg.PoolClient, input: CreditInput): Promise<number | null> {
  if (input.currency !== 'RP' || !CAPPED_REASONS.includes(input.reason)) {
    return input.amount;
  }
  const remaining = await capRemaining(client, input);
  if (input.amount <= remaining) {
    return input.amount;
  }
  if (!PARTIAL_AT_CAP_REASONS.includes(input.reason)) {
    throw new CapDecisionPendingError(input.reason);
  }
  return remaining === 0 ? null : remaining;
}

async function insertCredit(
  client: pg.PoolClient,
  input: CreditInput,
  amount: number,
): Promise<string> {
  const reviewHours = input.currency === 'RP' ? input.policy.reviewWindowHours : 0;
  const result = await client.query<{ id: string }>(
    `INSERT INTO ledger_entries
       (user_id, currency, amount, reason, ref_type, ref_id, available_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7))
     RETURNING id`,
    [
      input.userId,
      input.currency,
      amount,
      input.reason,
      input.refType,
      input.refId,
      reviewHours,
    ],
  );
  return result.rows[0]!.id;
}

export function credit(pool: pg.Pool, input: CreditInput): Promise<CreditResult> {
  assertPositiveInteger(input.amount);
  return withTransaction(pool, (client) => creditInTransaction(client, input));
}

/** For callers whose credit must commit or fail with their own changes. */
export async function creditInTransaction(
  client: pg.PoolClient,
  input: CreditInput,
): Promise<CreditResult> {
  assertPositiveInteger(input.amount);
  const { status, risk_state: riskState } = await lockUserRisk(client, input.userId);
  if (input.currency === 'RP' && status !== 'active') {
    throw new LedgerRejectedError(`RP cannot be earned while status is ${status}`);
  }
  if ((await entryExists(client, input)) || (input.currency === 'RP' && (await withheldExists(client, input)))) {
    return { outcome: 'duplicate' };
  }
  const amount = await applyCap(client, input);
  if (amount === null) {
    return { outcome: 'capped' };
  }
  if (shouldWithhold(input, riskState)) {
    const held = await client.query<{ id: string }>(
      `INSERT INTO withheld_credits (user_id, amount, reason, ref_type, ref_id, review_hours, state_at_time)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [input.userId, amount, input.reason, input.refType, input.refId, input.policy.reviewWindowHours, riskState],
    );
    return { outcome: 'withheld', withheldId: held.rows[0]!.id, amount };
  }
  const entryId = await insertCredit(client, input, amount);
  return { outcome: 'credited', entryId, amount };
}

/**
 * Pays a withheld credit once, after a reviewer cleared the player: the same
 * reference as the credit it stood in for, the normal review window, no cap
 * (it was capped when it was earned). Null if it was somehow paid already.
 */
export async function creditWithheldInTransaction(
  client: pg.PoolClient,
  row: { user_id: string; amount: number; reason: string; ref_type: string; ref_id: string; review_hours: number },
): Promise<string | null> {
  const key = { currency: 'RP' as const, reason: row.reason, refType: row.ref_type, refId: row.ref_id };
  if (await entryExists(client, key)) return null;
  const result = await client.query<{ id: string }>(
    `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
     VALUES ($1, 'RP', $2, $3, $4, $5, now() + make_interval(hours => $6)) RETURNING id`,
    [row.user_id, row.amount, row.reason, row.ref_type, row.ref_id, row.review_hours],
  );
  return result.rows[0]!.id;
}

/**
 * Uses clock_timestamp(), never now(): now() is frozen when a transaction
 * starts, so a transaction that began before another's debit committed would
 * see that debit as still in the future and spend the same RP again.
 */
export async function readBalance(
  db: pg.Pool | pg.PoolClient,
  userId: string,
  currency: Currency,
): Promise<Balance> {
  const result = await db.query<{ available: string; pending: string }>(
    `SELECT COALESCE(SUM(amount) FILTER (WHERE available_at <= clock_timestamp()), 0) AS available,
            COALESCE(SUM(amount) FILTER (WHERE available_at > clock_timestamp()), 0) AS pending
     FROM ledger_entries WHERE user_id = $1 AND currency = $2`,
    [userId, currency],
  );
  const row = result.rows[0]!;
  return { available: Number(row.available), pending: Number(row.pending) };
}

export function getBalance(
  pool: pg.Pool,
  userId: string,
  currency: Currency,
): Promise<Balance> {
  return readBalance(pool, userId, currency);
}

/** Takes RP from the available balance at once. XP can never be debited. */
export function debitRp(pool: pg.Pool, input: DebitInput): Promise<DebitResult> {
  assertPositiveInteger(input.amount);
  return withTransaction(pool, (client) => debitRpInTransaction(client, input));
}

/** For callers whose debit must commit or fail with their own changes (withdrawals). */
export async function debitRpInTransaction(client: pg.PoolClient, input: DebitInput): Promise<DebitResult> {
  assertPositiveInteger(input.amount);
  {
    await lockUser(client, input.userId);
    if (await entryExists(client, { ...input, currency: 'RP' })) {
      return { outcome: 'duplicate' };
    }
    const { available } = await readBalance(client, input.userId, 'RP');
    if (available < input.amount) {
      return { outcome: 'insufficient' };
    }
    const result = await client.query<{ id: string }>(
      `INSERT INTO ledger_entries
         (user_id, currency, amount, reason, ref_type, ref_id, available_at)
       VALUES ($1, 'RP', $2, $3, $4, $5, now())
       RETURNING id`,
      [input.userId, -input.amount, input.reason, input.refType, input.refId],
    );
    return { outcome: 'debited', entryId: result.rows[0]!.id };
  }
}

/**
 * Account deletion below the minimum payout (decision S11): the remaining RP
 * is forfeited with adjustment rows, never by editing or deleting rows. The
 * pending part is cancelled when it would have become available.
 */
export async function forfeitRpInTransaction(client: pg.PoolClient, userId: string): Promise<number> {
  await lockUser(client, userId);
  const { available, pending } = await readBalance(client, userId, 'RP');
  if (available > 0) {
    await client.query(
      `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
       VALUES ($1, 'RP', $2, 'adjustment', 'adjustment', $3, clock_timestamp())
       ON CONFLICT DO NOTHING`,
      [userId, -available, `forfeit:${userId}:available`],
    );
  }
  if (pending > 0) {
    await client.query(
      `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
       SELECT $1, 'RP', $2, 'adjustment', 'adjustment', $3, MAX(available_at)
       FROM ledger_entries WHERE user_id = $1 AND currency = 'RP' AND available_at > clock_timestamp()
       ON CONFLICT DO NOTHING`,
      [userId, -pending, `forfeit:${userId}:pending`],
    );
  }
  return Math.max(available, 0) + Math.max(pending, 0);
}

interface OriginalEntry {
  user_id: string;
  currency: Currency;
  reason: string;
}

async function readEntry(db: pg.Pool | pg.PoolClient, entryId: string): Promise<OriginalEntry> {
  const result = await db.query<OriginalEntry>(
    'SELECT user_id, currency, reason FROM ledger_entries WHERE id = $1',
    [entryId],
  );
  const entry = result.rows[0];
  if (!entry) {
    throw new LedgerRejectedError(`Unknown ledger entry: ${entryId}`);
  }
  if (entry.reason === 'reversal') {
    throw new LedgerRejectedError('A reversal cannot be reversed');
  }
  return entry;
}

/** Corrects an entry with a new row. The original never changes. */
export async function reverseEntry(pool: pg.Pool, entryId: string): Promise<ReversalResult> {
  await readEntry(pool, entryId);
  return withTransaction(pool, (client) => reverseEntryInTransaction(client, entryId));
}

/** For callers whose reversal must commit with their own changes (failed payouts). */
export async function reverseEntryInTransaction(
  client: pg.PoolClient,
  entryId: string,
): Promise<ReversalResult> {
  const original = await readEntry(client, entryId);
  {
    await lockUser(client, original.user_id);
    const key = {
      currency: original.currency,
      reason: 'reversal',
      refType: 'ledger_entry',
      refId: entryId,
    };
    if (await entryExists(client, key)) {
      return { outcome: 'duplicate' };
    }
    const result = await client.query<{ id: string }>(
      `INSERT INTO ledger_entries
         (user_id, currency, amount, reason, ref_type, ref_id, reversal_of, available_at)
       SELECT user_id, currency, -amount, 'reversal', 'ledger_entry', id::text, id, available_at
       FROM ledger_entries WHERE id = $1
       RETURNING id`,
      [entryId],
    );
    return { outcome: 'reversed', entryId: result.rows[0]!.id };
  }
}

import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { IdentityProvider } from '../../providers/identity/identity.provider.js';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';
import { configForUser } from '../config/config.service.js';
import { debitRpInTransaction, reverseEntryInTransaction } from '../ledger/ledger.service.js';
import { writeAudit, type Staff, actorOf } from '../staff/staff.service.js';
import type { BankDirectory } from './banks.js';
import type { PayoutProvider, PayoutStatus, SendOutcome } from '../../providers/payout/payout.provider.js';
import { destinationDetails, type DestinationKeys } from './destinations.service.js';
import { guardrail } from './finance.service.js';
import { orderBy, paging, Where, type ListQuery } from '../staff/listing.js';

// Withdrawals (prompt 4, decision T15). The debit is written when the player
// asks, under a per-user lock; the ledger never changes a row. One payout
// reference is made per withdrawal and reused on every retry.

type Db = pg.Pool | pg.PoolClient;

export interface PayoutDeps extends DestinationKeys {
  /** Providers by name; config picks one per method (payout_providers). */
  providers: Record<string, PayoutProvider>;
  /** Cached bank lists (24 hours, last good copy kept). One is made if missing. */
  banks?: BankDirectory;
  /** BVN/NIN checks above a set amount (S2); "not available" when missing. */
  identity?: IdentityProvider;
}

export type WithdrawalStatus =
  | 'in_review'
  | 'held'
  | 'approved'
  | 'sending'
  | 'sent'
  | 'paid'
  | 'failed'
  | 'rejected'
  | 'cancelled';

interface WithdrawalRow {
  id: string;
  user_id: string;
  method: 'bank' | 'airtime';
  destination_id: string;
  amount_rp: number;
  amount_kobo: string;
  fee_kobo: string;
  payout_reference: string;
  provider: string;
  debit_entry_id: string;
  status: WithdrawalStatus;
  hold_until: Date | null;
  attempts: number;
  reason: string | null;
  created_at: Date;
}

const OPEN: WithdrawalStatus[] = ['in_review', 'held', 'approved', 'sending', 'sent'];
const MAX_SEND_ATTEMPTS = 5;

export function providerFor(deps: PayoutDeps, config: CountryConfig, method: 'bank' | 'airtime'): PayoutProvider {
  const name = config.payout_providers[method];
  const provider = deps.providers[name];
  if (!provider) throw new AuthError('payouts_not_available', 409);
  return provider;
}

/** RP to kobo at the country's rate, rounded down. Null while the rate is TBD. */
export function toKobo(config: CountryConfig, amountRp: number): number | null {
  const rate = config.rp_to_minor_unit_rate;
  if (!rate) return null;
  return Math.floor((amountRp * rate.minor_units) / rate.rp);
}

function view(row: WithdrawalRow) {
  return {
    id: row.id,
    method: row.method,
    amount_rp: row.amount_rp,
    amount_kobo: Number(row.amount_kobo),
    fee_kobo: Number(row.fee_kobo),
    status: row.status,
    hold_until: row.hold_until,
    reason: row.reason,
    created_at: row.created_at,
  };
}

async function audit(db: Db, actor: string, row: { id: string }, action: string, after: unknown) {
  await writeAudit(db, { actor, action, entity: 'withdrawal', entityId: row.id, after });
}

interface RequestInput {
  userId: string;
  idempotencyKey: string;
  destinationId: string;
  amountRp: number;
  nowMs: number;
}

async function eligibility(client: pg.PoolClient, userId: string, nowMs: number) {
  const result = await client.query<{ status: string; adult: boolean; frozen: boolean; risk_state: string }>(
    `SELECT u.status, COALESCE(u.adult_from <= $2::date, false) AS adult, u.wallet_frozen_at IS NOT NULL AS frozen, u.risk_state
     FROM users u WHERE u.id = $1`,
    [userId, new Date(nowMs).toISOString().slice(0, 10)],
  );
  return result.rows[0]!;
}

/** POST /v1/withdrawals. A repeat with the same idempotency key returns the original. */
export async function requestWithdrawal(pool: pg.Pool, deps: PayoutDeps, input: RequestInput) {
  if (!Number.isInteger(input.amountRp) || input.amountRp <= 0) throw new AuthError('invalid_amount', 400);
  return withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`wallet:${input.userId}`]);
    const repeat = await client.query<WithdrawalRow>(
      'SELECT * FROM withdrawals WHERE user_id = $1 AND idempotency_key = $2',
      [input.userId, input.idempotencyKey],
    );
    if (repeat.rows[0]) return view(repeat.rows[0]);

    const user = await eligibility(client, input.userId, input.nowMs);
    if (!user.adult) throw new AuthError('not_available', 403);
    if (user.status !== 'active') throw new AuthError('account_not_active', 409);
    if (user.frozen) throw new AuthError('wallet_frozen', 409);

    const config = await configForUser(client, input.userId);
    const destination = await client.query<{ method: 'bank' | 'airtime'; name_match: boolean | null }>(
      `SELECT method, name_match FROM payout_destinations WHERE id = $1 AND user_id = $2 AND status = 'verified'`,
      [input.destinationId, input.userId],
    );
    const method = destination.rows[0]?.method;
    if (!method) throw new AuthError('unknown_destination', 400);
    if (method === 'bank' && destination.rows[0]!.name_match !== true) throw new AuthError('name_mismatch', 409);

    const amountKobo = toKobo(config, input.amountRp);
    const minimum = config.min_payout[method];
    if (amountKobo === null || minimum === null) throw new AuthError('payouts_not_available', 409);
    if (amountKobo < minimum) throw new AuthError('below_minimum', 409);
    const feeKobo = config.payout_fees_kobo[method];
    if (amountKobo - feeKobo <= 0) throw new AuthError('below_minimum', 409);
    // Hook for BVN/NIN above a set amount (S2, lawyer pending).
    if (config.identity_check_min_kobo !== null && amountKobo >= config.identity_check_min_kobo) {
      const id = await client.query<{ id_check_status: string }>(
        'SELECT id_check_status FROM user_identity WHERE user_id = $1',
        [input.userId],
      );
      if (id.rows[0]?.id_check_status !== 'passed') throw new AuthError('id_check_required', 409);
    }
    const provider = providerFor(deps, config, method);

    const id = randomUUID();
    const debit = await debitRpInTransaction(client, {
      userId: input.userId,
      amount: input.amountRp,
      reason: 'withdrawal',
      refType: 'withdrawal',
      refId: id,
    });
    if (debit.outcome === 'insufficient') throw new AuthError('insufficient_balance', 409);
    if (debit.outcome !== 'debited') throw new AuthError('duplicate_withdrawal', 409);

    const earlier = await client.query('SELECT 1 FROM withdrawals WHERE user_id = $1 AND status = $2 LIMIT 1', [
      input.userId,
      'paid',
    ]);
    const firstHoldMs = earlier.rowCount ? 0 : config.first_withdrawal_hold_hours * 3600_000;
    // Held for a person to look at when the risk score reaches the hold level (M6).
    const held = user.risk_state !== 'ok';
    const result = await client.query<WithdrawalRow>(
      `INSERT INTO withdrawals
         (id, user_id, idempotency_key, method, destination_id, amount_rp, amount_kobo, fee_kobo,
          rate_rp, rate_kobo, payout_reference, provider, debit_entry_id, status, hold_until, reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
               CASE WHEN $15::bigint > 0 THEN to_timestamp(($16::bigint + $15::bigint) / 1000.0) END, $17)
       RETURNING *`,
      [
        id, input.userId, input.idempotencyKey, method, input.destinationId, input.amountRp, amountKobo, feeKobo,
        config.rp_to_minor_unit_rate!.rp, config.rp_to_minor_unit_rate!.minor_units,
        `GR-${id.replaceAll('-', '')}`, provider.name, debit.entryId, held ? 'held' : 'in_review',
        firstHoldMs, input.nowMs, held ? 'risk_review' : null,
      ],
    );
    const row = result.rows[0]!;
    await audit(client, `user:${input.userId}`, row, 'request', view(row));
    return view(row);
  });
}

export async function withdrawalForUser(pool: pg.Pool, userId: string, id: string) {
  const result = await pool.query<WithdrawalRow>('SELECT * FROM withdrawals WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!result.rows[0]) throw new AuthError('unknown_withdrawal', 404);
  return view(result.rows[0]);
}

async function lockWithdrawal(client: pg.PoolClient, id: string): Promise<WithdrawalRow> {
  const result = await client.query<WithdrawalRow>('SELECT * FROM withdrawals WHERE id = $1 FOR UPDATE', [id]);
  if (!result.rows[0]) throw new AuthError('unknown_withdrawal', 404);
  return result.rows[0];
}

async function setStatus(
  client: pg.PoolClient,
  row: WithdrawalRow,
  status: WithdrawalStatus,
  extra: { reason?: string | null; reviewerId?: string; transferId?: string | null } = {},
) {
  await client.query(
    `UPDATE withdrawals SET status = $2, reason = COALESCE($3, reason), reviewer_id = COALESCE($4, reviewer_id),
       provider_transfer_id = COALESCE($5, provider_transfer_id), updated_at = now()
     WHERE id = $1`,
    [row.id, status, extra.reason ?? null, extra.reviewerId ?? null, extra.transferId ?? null],
  );
}

/** Returns the points: a new reversal row, never an edit (Rule 4, Rule 8). */
async function returnPoints(client: pg.PoolClient, row: WithdrawalRow): Promise<void> {
  await reverseEntryInTransaction(client, row.debit_entry_id);
}

/** Staff review: approve, reject (points returned) or hold. */
export async function reviewWithdrawal(
  pool: pg.Pool,
  input: { id: string; action: 'approve' | 'reject' | 'hold'; reason?: string; staff: Staff; nowMs: number },
) {
  return withTransaction(pool, async (client) => {
    const row = await lockWithdrawal(client, input.id);
    if (row.status !== 'in_review' && row.status !== 'held') throw new AuthError('not_reviewable', 409);
    const actor = actorOf(input.staff);
    if (input.action === 'reject') {
      if (!input.reason) throw new AuthError('reason_required', 400);
      await returnPoints(client, row);
      await setStatus(client, row, 'rejected', { reason: input.reason, reviewerId: input.staff.id });
      await audit(client, actor, row, 'reject', { reason: input.reason });
      return { id: row.id, status: 'rejected' };
    }
    if (input.action === 'hold') {
      if (!input.reason) throw new AuthError('reason_required', 400);
      await setStatus(client, row, 'held', { reason: input.reason, reviewerId: input.staff.id });
      await audit(client, actor, row, 'hold', { reason: input.reason });
      return { id: row.id, status: 'held' };
    }
    if (row.hold_until && row.hold_until.getTime() > input.nowMs) throw new AuthError('first_withdrawal_hold', 409);
    const country = await client.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [row.user_id]);
    const limit = await guardrail(client, country.rows[0]!.country, input.nowMs);
    if (limit.payoutsKobo + Number(row.amount_kobo) > limit.limitKobo) {
      await setStatus(client, row, 'held', { reason: 'payout_limit', reviewerId: input.staff.id });
      await audit(client, actor, row, 'hold', { reason: 'payout_limit', ...limit });
      return { id: row.id, status: 'held', reason: 'payout_limit' };
    }
    await setStatus(client, row, 'approved', { reviewerId: input.staff.id });
    await audit(client, actor, row, 'approve', {});
    return { id: row.id, status: 'approved' };
  });
}

async function applyOutcome(
  pool: pg.Pool,
  id: string,
  actor: string,
  outcome: SendOutcome | PayoutStatus,
): Promise<WithdrawalStatus> {
  return withTransaction(pool, async (client) => {
    const row = await lockWithdrawal(client, id);
    if (row.status !== 'sending' && row.status !== 'sent') return row.status;
    switch (outcome.kind) {
      case 'accepted':
        await setStatus(client, row, 'sent', { transferId: outcome.transferId });
        await audit(client, actor, row, 'sent', { transfer_id: outcome.transferId });
        return 'sent';
      case 'paid':
        await setStatus(client, row, 'paid', { transferId: outcome.transferId });
        await audit(client, actor, row, 'paid', { transfer_id: outcome.transferId });
        return 'paid';
      case 'failed':
        await returnPoints(client, row);
        await setStatus(client, row, 'failed', { reason: outcome.reason });
        await audit(client, actor, row, 'failed', { reason: outcome.reason });
        return 'failed';
      case 'not_found':
        // The provider never got it: send again with the same reference.
        if (row.status === 'sending') {
          const next = row.attempts >= MAX_SEND_ATTEMPTS ? 'held' : 'approved';
          await setStatus(client, row, next, next === 'held' ? { reason: 'payout_unclear' } : {});
          await audit(client, actor, row, next === 'held' ? 'hold' : 'retry', { attempts: row.attempts });
          return next;
        }
        return row.status;
      default:
        // pending or unknown: ask again later, never send blind.
        return row.status;
    }
  });
}

/** The send-payouts job: one approved withdrawal at a time, claimed with SKIP LOCKED. */
export async function sendNextPayout(pool: pg.Pool, deps: PayoutDeps): Promise<WithdrawalStatus | null> {
  const claimed = await withTransaction(pool, async (client) => {
    const result = await client.query<WithdrawalRow>(
      `SELECT * FROM withdrawals WHERE status = 'approved' AND (hold_until IS NULL OR hold_until <= now())
       ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    const row = result.rows[0];
    if (!row) return null;
    await client.query(`UPDATE withdrawals SET status = 'sending', attempts = attempts + 1, updated_at = now() WHERE id = $1`, [
      row.id,
    ]);
    await audit(client, 'system:send-payouts', row, 'sending', { attempt: row.attempts + 1 });
    return row;
  });
  if (!claimed) return null;
  const provider = deps.providers[claimed.provider];
  if (!provider) return applyOutcome(pool, claimed.id, 'system:send-payouts', { kind: 'unknown', reason: 'no_provider' });
  const details = await destinationDetails(pool, deps, claimed.destination_id);
  const amountKobo = Number(claimed.amount_kobo) - Number(claimed.fee_kobo);
  const outcome =
    details.method === 'bank'
      ? await provider.sendBank({
          reference: claimed.payout_reference,
          amountKobo,
          bankCode: details.bankCode,
          accountNumber: details.accountNumber,
          narration: 'Globe Rush reward',
        })
      : await provider.sendAirtime({ reference: claimed.payout_reference, amountKobo, phone: details.phone });
  return applyOutcome(pool, claimed.id, 'system:send-payouts', outcome);
}

/** The reconcile job: asks the provider about anything sending or sent. */
export async function reconcilePayouts(pool: pg.Pool, deps: PayoutDeps, olderThanMs = 60_000): Promise<number> {
  const result = await pool.query<WithdrawalRow>(
    `SELECT * FROM withdrawals WHERE status IN ('sending', 'sent')
       AND updated_at <= now() - make_interval(secs => $1::double precision / 1000)
     ORDER BY updated_at LIMIT 50`,
    [olderThanMs],
  );
  for (const row of result.rows) {
    const provider = deps.providers[row.provider];
    if (!provider) continue;
    const status = await provider.status(row.payout_reference, row.method);
    await applyOutcome(pool, row.id, 'system:reconcile-payouts', status);
  }
  return result.rows.length;
}

/**
 * Provider webhook. The secret hash is checked, then the status is confirmed
 * by asking the provider directly; the webhook body alone decides nothing.
 */
export async function handlePayoutWebhook(
  pool: pg.Pool,
  deps: PayoutDeps,
  input: { providerName: string; headers: Record<string, string | string[] | undefined>; body: unknown },
) {
  const provider = deps.providers[input.providerName];
  const data = (input.body as { data?: { reference?: unknown } } | null)?.data;
  const reference = typeof data?.reference === 'string' ? data.reference : null;
  let outcome: 'accepted' | 'rejected' | 'duplicate' = 'rejected';
  let reason: string | null = null;
  let status: WithdrawalStatus | null = null;
  if (!provider || !provider.verifyWebhook(input.headers)) {
    reason = 'bad_signature';
  } else if (!reference) {
    reason = 'no_reference';
  } else {
    const found = await pool.query<WithdrawalRow>('SELECT * FROM withdrawals WHERE payout_reference = $1', [reference]);
    const row = found.rows[0];
    if (!row) {
      reason = 'unknown_reference';
    } else if (row.status !== 'sending' && row.status !== 'sent') {
      outcome = 'duplicate';
      reason = `already_${row.status}`;
    } else {
      const confirmed = await provider.status(reference, row.method);
      status = await applyOutcome(pool, row.id, `webhook:${provider.name}`, confirmed);
      outcome = 'accepted';
    }
  }
  await pool.query(
    `INSERT INTO callback_log (provider, query, provider_txn_id, outcome, reason) VALUES ($1, $2, $3, $4, $5)`,
    [input.providerName, JSON.stringify(input.body ?? null).slice(0, 4000), reference, outcome, reason],
  );
  return { outcome, status };
}

/** For account deletion: unsent withdrawals are cancelled and their points returned. */
export async function cancelUnsent(client: pg.PoolClient, userId: string, actor: string): Promise<number> {
  const result = await client.query<WithdrawalRow>(
    `SELECT * FROM withdrawals WHERE user_id = $1 AND status IN ('in_review', 'held', 'approved') FOR UPDATE`,
    [userId],
  );
  for (const row of result.rows) {
    await returnPoints(client, row);
    await setStatus(client, row, 'cancelled', { reason: 'account_deleted' });
    await audit(client, actor, row, 'cancel', { reason: 'account_deleted' });
  }
  return result.rows.length;
}

export async function unsentWithdrawalRp(db: Db, userId: string): Promise<number> {
  const result = await db.query<{ total: string | null }>(
    `SELECT SUM(amount_rp) AS total FROM withdrawals WHERE user_id = $1 AND status IN ('in_review', 'held', 'approved')`,
    [userId],
  );
  return Number(result.rows[0]!.total ?? 0);
}

export async function hasSentWithdrawal(db: Db, userId: string): Promise<boolean> {
  const result = await db.query(`SELECT 1 FROM withdrawals WHERE user_id = $1 AND status IN ('sending', 'sent') LIMIT 1`, [
    userId,
  ]);
  return Boolean(result.rowCount);
}

export async function openWithdrawals(db: Db, userId: string) {
  const result = await db.query<WithdrawalRow>(
    `SELECT * FROM withdrawals WHERE user_id = $1 AND status = ANY($2) ORDER BY created_at`,
    [userId, OPEN],
  );
  return result.rows.map(view);
}

/** The review queue for staff. */
export async function listWithdrawals(db: Db, status?: WithdrawalStatus) {
  const result = await db.query(
    `SELECT w.id, w.user_id, w.method, w.amount_rp, w.amount_kobo::int AS amount_kobo, w.status, w.reason,
            w.hold_until, w.attempts, w.created_at, d.bank_name, d.account_last4, d.resolved_name
     FROM withdrawals w JOIN payout_destinations d ON d.id = w.destination_id
     WHERE ($1::text IS NULL OR w.status = $1) ORDER BY w.created_at LIMIT 200`,
    [status ?? null],
  );
  return result.rows;
}

export const WITHDRAWAL_SORTABLE = ['asked', 'amount', 'status', 'updated'] as const;

export interface WithdrawalListQuery extends ListQuery {
  status?: WithdrawalStatus;
  method?: 'bank' | 'airtime';
}

/** Escapes LIKE wildcards in search text, so it is matched as plain text. */
export function likeText(text: string): string {
  return `%${text.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
}

/**
 * The review queue for staff, 25 a page. Search matches the player id (or its
 * first 8 characters), the withdrawal id's first 8 characters, the account's
 * last 4 digits or the name the bank gave. Account numbers are never shown.
 */
export async function listWithdrawalsPaged(db: Db, query: WithdrawalListQuery) {
  const where = new Where();
  const q = query.q?.trim() ?? '';
  if (q) {
    const any: string[] = [];
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q)) {
      const id = where.param(q);
      any.push(`w.user_id = ${id}::uuid`, `w.id = ${id}::uuid`);
    } else if (/^[0-9a-f]{8}$/i.test(q)) {
      const prefix = where.param(`${q.toLowerCase()}%`);
      any.push(`w.user_id::text LIKE ${prefix}`, `w.id::text LIKE ${prefix}`);
    }
    if (/^[0-9]{4}$/.test(q)) any.push(`d.account_last4 = ${where.param(q)}`);
    if (q.length >= 3 && !/^[0-9]+$/.test(q)) any.push(`d.resolved_name ILIKE ${where.param(likeText(q))}`);
    where.add(any.length ? `(${any.join(' OR ')})` : 'false');
  }
  if (query.status) where.add(`w.status = ${where.param(query.status)}`);
  if (query.method) where.add(`w.method = ${where.param(query.method)}`);
  where.dateRange('w.created_at', query);
  const { page, pageSize, offset } = paging(query);
  const from = `FROM withdrawals w JOIN payout_destinations d ON d.id = w.destination_id ${where.sql()}`;
  const total = await db.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, where.params);
  const rows = await db.query(
    `SELECT w.id, w.user_id, w.method, w.amount_rp, w.amount_kobo::int AS amount_kobo, w.status, w.reason,
            w.hold_until, w.attempts, w.created_at, w.updated_at, d.bank_name, d.account_last4, d.resolved_name
     ${from}
     ${orderBy(query, { asked: 'w.created_at', amount: 'w.amount_rp', status: 'w.status', updated: 'w.updated_at' }, { sort: 'asked', dir: 'desc' }, 'w.id')}
     LIMIT ${pageSize} OFFSET ${offset}`,
    where.params,
  );
  return { rows: rows.rows, total: total.rows[0]!.n, page, page_size: pageSize };
}

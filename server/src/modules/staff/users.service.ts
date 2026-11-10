import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import { keyedHash, normalizeNigerianPhone } from '../auth/phone.js';
import { configForUser, toCreditPolicy } from '../config/config.service.js';
import { creditInTransaction, debitRpInTransaction, readBalance } from '../ledger/ledger.service.js';
import { actorOf, writeAudit, type Staff } from './staff.service.js';

// Staff tools for player records (prompt 14): search, a full record, wallet
// freeze, risk flags and manual adjustments. Every change goes to audit_log.

/** By user id, display name, or phone (matched through the keyed hash; numbers are never stored in plain). */
export async function searchUsers(pool: pg.Pool, phoneHashKey: Buffer, query: string) {
  const q = query.trim();
  const phone = normalizeNigerianPhone(q);
  const result = await pool.query(
    `SELECT id, display_name, country, status, created_at, wallet_frozen_at IS NOT NULL AS frozen
     FROM users
     WHERE id::text = $1 OR ($2::text IS NOT NULL AND phone_hash = $2) OR ($3 <> '' AND display_name ILIKE $3)
     ORDER BY created_at DESC LIMIT 25`,
    [q, phone ? keyedHash(phoneHashKey, 'phone', phone) : null, q.length >= 3 ? `%${q}%` : ''],
  );
  return result.rows;
}

export async function userRecord(pool: pg.Pool, userId: string) {
  const user = await pool.query(
    `SELECT id, display_name, country, status, adult_from, wallet_frozen_at, created_at,
            COALESCE(adult_from <= (now() AT TIME ZONE 'UTC')::date, false) AS is_adult
     FROM users WHERE id = $1`,
    [userId],
  );
  if (!user.rows[0]) throw new AuthError('unknown_user', 404);
  const [rp, xp, ledger, flags, withdrawals, destinations, referrals] = await Promise.all([
    readBalance(pool, userId, 'RP'),
    readBalance(pool, userId, 'XP'),
    pool.query(
      `SELECT id, currency, amount::int AS amount, reason, ref_type, ref_id, available_at, created_at
       FROM ledger_entries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [userId],
    ),
    pool.query(`SELECT id, signal, score, details, resolved_by, resolved_at, created_at FROM risk_flags WHERE user_id = $1 ORDER BY created_at DESC`, [userId]),
    pool.query(
      `SELECT id, method, amount_rp, amount_kobo::int AS amount_kobo, status, reason, created_at FROM withdrawals
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [userId],
    ),
    pool.query(
      `SELECT id, method, bank_name, account_last4, resolved_name, status FROM payout_destinations WHERE user_id = $1`,
      [userId],
    ),
    pool.query(
      `SELECT referrer_id, referred_id, status, block_reason, play_days, created_at FROM referrals
       WHERE referrer_id = $1 OR referred_id = $1`,
      [userId],
    ),
  ]);
  return {
    user: user.rows[0],
    balances: { rp, xp },
    ledger: ledger.rows,
    risk_flags: flags.rows,
    withdrawals: withdrawals.rows,
    destinations: destinations.rows,
    referrals: referrals.rows,
  };
}

export async function setWalletFrozen(pool: pg.Pool, input: { userId: string; frozen: boolean; reason: string; staff: Staff }) {
  return withTransaction(pool, async (client) => {
    const result = await client.query(
      `UPDATE users SET wallet_frozen_at = CASE WHEN $2 THEN COALESCE(wallet_frozen_at, now()) END WHERE id = $1`,
      [input.userId, input.frozen],
    );
    if (!result.rowCount) throw new AuthError('unknown_user', 404);
    await writeAudit(client, {
      actor: actorOf(input.staff),
      action: input.frozen ? 'freeze_wallet' : 'unfreeze_wallet',
      entity: 'user',
      entityId: input.userId,
      after: { reason: input.reason },
    });
    return { id: input.userId, frozen: input.frozen };
  });
}

export async function resolveRiskFlag(pool: pg.Pool, input: { id: string; note: string; staff: Staff }) {
  return withTransaction(pool, async (client) => {
    const result = await client.query(
      `UPDATE risk_flags SET resolved_by = $2, resolved_at = now() WHERE id = $1 AND resolved_at IS NULL RETURNING user_id`,
      [input.id, actorOf(input.staff)],
    );
    if (!result.rowCount) throw new AuthError('unknown_or_resolved_flag', 404);
    await writeAudit(client, { actor: actorOf(input.staff), action: 'resolve', entity: 'risk_flag', entityId: input.id, after: { note: input.note } });
    return { id: input.id, resolved: true };
  });
}

async function applyAdjustment(
  client: pg.PoolClient,
  request: { id: string; user_id: string; amount_rp: number },
): Promise<string> {
  if (request.amount_rp > 0) {
    const config = await configForUser(client, request.user_id);
    const credited = await creditInTransaction(client, {
      userId: request.user_id,
      currency: 'RP',
      amount: request.amount_rp,
      reason: 'adjustment',
      refType: 'adjustment',
      refId: request.id,
      policy: toCreditPolicy(config),
    });
    if (credited.outcome !== 'credited') throw new AuthError('adjustment_not_applied', 409);
    return credited.entryId;
  }
  const debited = await debitRpInTransaction(client, {
    userId: request.user_id,
    amount: -request.amount_rp,
    reason: 'adjustment',
    refType: 'adjustment',
    refId: request.id,
  });
  if (debited.outcome === 'insufficient') throw new AuthError('insufficient_balance', 409);
  if (debited.outcome !== 'debited') throw new AuthError('adjustment_not_applied', 409);
  return debited.entryId;
}

/**
 * A manual RP correction. Small ones apply at once; at or above
 * `adjustment_second_approver_rp` they wait for a different admin.
 */
export async function requestAdjustment(
  pool: pg.Pool,
  input: { userId: string; amountRp: number; reason: string; staff: Staff },
) {
  if (!Number.isInteger(input.amountRp) || input.amountRp === 0) throw new AuthError('invalid_amount', 400);
  const config = await configForUser(pool, input.userId);
  const needsSecond = Math.abs(input.amountRp) >= config.adjustment_second_approver_rp;
  return withTransaction(pool, async (client) => {
    const created = await client.query<{ id: string; user_id: string; amount_rp: number }>(
      `INSERT INTO adjustment_requests (user_id, amount_rp, reason, requested_by) VALUES ($1, $2, $3, $4)
       RETURNING id, user_id, amount_rp`,
      [input.userId, input.amountRp, input.reason, input.staff.id],
    );
    const request = created.rows[0]!;
    await writeAudit(client, {
      actor: actorOf(input.staff),
      action: 'request',
      entity: 'adjustment',
      entityId: request.id,
      after: { user_id: input.userId, amount_rp: input.amountRp, reason: input.reason },
    });
    if (needsSecond) return { id: request.id, status: 'pending', needs_second_admin: true };
    const entryId = await applyAdjustment(client, request);
    await client.query(`UPDATE adjustment_requests SET status = 'applied', entry_id = $2, decided_at = now() WHERE id = $1`, [
      request.id,
      entryId,
    ]);
    await writeAudit(client, { actor: actorOf(input.staff), action: 'apply', entity: 'adjustment', entityId: request.id });
    return { id: request.id, status: 'applied' };
  });
}

export async function decideAdjustment(pool: pg.Pool, input: { id: string; approve: boolean; staff: Staff }) {
  return withTransaction(pool, async (client) => {
    const found = await client.query<{ id: string; user_id: string; amount_rp: number; requested_by: string; status: string }>(
      'SELECT id, user_id, amount_rp, requested_by, status FROM adjustment_requests WHERE id = $1 FOR UPDATE',
      [input.id],
    );
    const request = found.rows[0];
    if (!request) throw new AuthError('unknown_adjustment', 404);
    if (request.status !== 'pending') throw new AuthError('already_decided', 409);
    if (request.requested_by === input.staff.id) throw new AuthError('needs_a_different_admin', 403);
    if (!input.approve) {
      await client.query(`UPDATE adjustment_requests SET status = 'declined', decided_at = now() WHERE id = $1`, [input.id]);
      await writeAudit(client, { actor: actorOf(input.staff), action: 'decline', entity: 'adjustment', entityId: input.id });
      return { id: input.id, status: 'declined' };
    }
    const entryId = await applyAdjustment(client, request);
    await client.query(
      `UPDATE adjustment_requests SET status = 'applied', approved_by = $2, entry_id = $3, decided_at = now() WHERE id = $1`,
      [input.id, input.staff.id, entryId],
    );
    await writeAudit(client, { actor: actorOf(input.staff), action: 'approve', entity: 'adjustment', entityId: input.id });
    return { id: input.id, status: 'applied' };
  });
}

export async function pendingAdjustments(pool: pg.Pool) {
  const result = await pool.query(
    `SELECT a.id, a.user_id, a.amount_rp, a.reason, s.email AS requested_by, a.created_at
     FROM adjustment_requests a JOIN staff_users s ON s.id = a.requested_by
     WHERE a.status = 'pending' ORDER BY a.created_at`,
  );
  return result.rows;
}

export async function auditLog(pool: pg.Pool, filter: { entity?: string; entityId?: string; limit?: number }) {
  const result = await pool.query(
    `SELECT id, actor, action, entity, entity_id, before, after, at FROM audit_log
     WHERE ($1::text IS NULL OR entity = $1) AND ($2::text IS NULL OR entity_id = $2)
     ORDER BY at DESC LIMIT $3`,
    [filter.entity ?? null, filter.entityId ?? null, Math.min(filter.limit ?? 100, 500)],
  );
  return result.rows;
}

import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import { keyedHash, normalizeNigerianPhone } from '../auth/phone.js';
import { configForUser, toCreditPolicy } from '../config/config.service.js';
import { creditInTransaction, debitRpInTransaction, readBalance } from '../ledger/ledger.service.js';
import { orderBy, paging, Where, type ListQuery } from './listing.js';
import { actorOf, writeAudit, type Staff } from './staff.service.js';

// Staff tools for player records (prompt 14): search, a full record, wallet
// freeze, risk flags and manual adjustments. Every change goes to audit_log.

/** The name players see when they haven't picked one (same as /v1/home). */
export const PLAYER_NAME_SQL = `COALESCE(u.display_name, 'Player ' || (1000 + abs(hashtext(u.id::text)) % 9000))`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const USER_SORTABLE = ['joined', 'name', 'rp', 'last_active'] as const;

export interface UserListQuery extends ListQuery {
  status?: 'active' | 'frozen' | 'deleted';
  age?: 'adult' | 'under18';
}

/**
 * Every player, newest first, 25 a page. Search matches the full phone (in
 * any Nigerian form, through the keyed hash), the last 4 digits, the player
 * id or its first 8 characters, the chosen name, or the "Player 1234" name.
 */
export async function listUsers(pool: pg.Pool, phoneHashKey: Buffer, query: UserListQuery) {
  const where = new Where();
  const q = query.q?.trim() ?? '';
  if (q) {
    const any: string[] = [];
    const phone = normalizeNigerianPhone(q);
    if (phone) any.push(`u.phone_hash = ${where.param(keyedHash(phoneHashKey, 'phone', phone))}`);
    if (/^[0-9]{4}$/.test(q)) any.push(`u.phone_last4 = ${where.param(q)}`);
    if (UUID.test(q)) any.push(`u.id = ${where.param(q)}::uuid`);
    else if (/^[0-9a-f]{8}$/i.test(q)) any.push(`u.id::text LIKE ${where.param(`${q.toLowerCase()}%`)}`);
    if (q.length >= 2) any.push(`${PLAYER_NAME_SQL} ILIKE ${where.param(`%${q.replace(/[%_\\]/g, '\\$&')}%`)}`);
    where.add(any.length ? `(${any.join(' OR ')})` : 'false');
  }
  if (query.status === 'frozen') where.add('u.wallet_frozen_at IS NOT NULL');
  else if (query.status) where.add(`u.status = ${where.param(query.status)} AND u.wallet_frozen_at IS NULL`);
  if (query.age === 'adult') where.add('u.adult_from <= CURRENT_DATE');
  if (query.age === 'under18') where.add('(u.adult_from IS NULL OR u.adult_from > CURRENT_DATE)');
  where.dateRange('u.created_at', query);
  const { page, pageSize, offset } = paging(query);
  const base = `FROM users u ${where.sql()}`;
  const total = await pool.query<{ n: number }>(`SELECT count(*)::int AS n ${base}`, where.params);
  const rows = await pool.query(
    `SELECT * FROM (
       SELECT u.id, ${PLAYER_NAME_SQL} AS name, u.display_name IS NULL AS name_generated, u.phone_last4,
              u.country, u.status, u.wallet_frozen_at IS NOT NULL AS frozen,
              COALESCE(u.adult_from <= CURRENT_DATE, false) AS is_adult, u.created_at,
              (SELECT COALESCE(SUM(l.amount) FILTER (WHERE l.available_at <= now()), 0)::int
                 FROM ledger_entries l WHERE l.user_id = u.id AND l.currency = 'RP') AS rp_available,
              (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_active
       ${base}
     ) u ${orderBy(query, { joined: 'u.created_at', name: 'u.name', rp: 'u.rp_available', last_active: 'u.last_active' }, { sort: 'joined', dir: 'desc' }, 'u.id')}
     LIMIT ${pageSize} OFFSET ${offset}`,
    where.params,
  );
  return { rows: rows.rows, total: total.rows[0]!.n, page, page_size: pageSize };
}

/** Kept for older callers: the first page of a search. */
export async function searchUsers(pool: pg.Pool, phoneHashKey: Buffer, query: string) {
  return (await listUsers(pool, phoneHashKey, { q: query })).rows;
}

/**
 * Players who joined before migration 0009 get their last 4 digits filled in.
 * Goes through each row once; a row that can't be read is skipped and counted,
 * never stopping the server from starting.
 */
export async function backfillPhoneLast4(
  pool: pg.Pool,
  decrypt: (stored: string) => string,
): Promise<{ filled: number; skipped: number }> {
  let filled = 0;
  let skipped = 0;
  let after = '00000000-0000-0000-0000-000000000000';
  for (;;) {
    const batch = await pool.query<{ id: string; phone_encrypted: string }>(
      `SELECT id, phone_encrypted FROM users
       WHERE phone_last4 IS NULL AND phone_encrypted IS NOT NULL AND id > $1
       ORDER BY id LIMIT 500`,
      [after],
    );
    if (!batch.rows.length) return { filled, skipped };
    for (const row of batch.rows) {
      after = row.id;
      let last4: string;
      try {
        last4 = decrypt(row.phone_encrypted).slice(-4);
      } catch {
        skipped += 1;
        continue;
      }
      await pool.query('UPDATE users SET phone_last4 = $2 WHERE id = $1 AND phone_last4 IS NULL', [row.id, last4]);
      filled += 1;
    }
  }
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

export const AUDIT_SORTABLE = ['at'] as const;

export interface AuditListQuery extends ListQuery {
  entity?: string;
  entity_id?: string;
  /** Who did it: staff, the system's jobs, players, webhooks, or command-line tools. */
  actor?: 'staff' | 'system' | 'user' | 'webhook' | 'cli' | 'dev';
}

/** The audit log for staff, newest first, 25 a page. */
export async function auditPaged(pool: pg.Pool, query: AuditListQuery) {
  const where = new Where();
  const q = query.q?.trim() ?? '';
  if (q) {
    const text = where.param(`%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
    where.add(`(actor ILIKE ${text} OR action ILIKE ${text} OR entity ILIKE ${text} OR entity_id ILIKE ${text})`);
  }
  if (query.entity) where.add(`entity = ${where.param(query.entity)}`);
  if (query.entity_id) where.add(`entity_id = ${where.param(query.entity_id)}`);
  if (query.actor) where.add(`actor LIKE ${where.param(`${query.actor}:%`)}`);
  where.dateRange('at', query);
  const { page, pageSize, offset } = paging(query);
  const total = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM audit_log ${where.sql()}`, where.params);
  const rows = await pool.query(
    `SELECT id, actor, action, entity, entity_id, before, after, at FROM audit_log ${where.sql()}
     ${orderBy(query, { at: 'at' }, { sort: 'at', dir: 'desc' }, 'id DESC')}
     LIMIT ${pageSize} OFFSET ${offset}`,
    where.params,
  );
  return { rows: rows.rows, total: total.rows[0]!.n, page, page_size: pageSize };
}

import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import type { IdentityIdType, IdentityProvider } from '../../providers/identity/identity.provider.js';
import { AuthError } from '../auth/auth.errors.js';
import { configForUser } from '../config/config.service.js';
import { writeAudit } from '../staff/staff.service.js';
import { legalNameOf } from './destinations.service.js';

// Screen 18, Verify identity (decision S2). Withdrawals at or above
// `identity_check_min_kobo` need a passed check (withdrawals.service.ts).
// The ID number goes only to the provider: it is never stored, logged or
// written to the audit log.

type IdStatus = 'none' | 'pending' | 'passed' | 'failed';

export interface IdentityView {
  status: IdStatus;
  checked_at: string | null;
  /** Withdrawals at or above this many kobo need a passed check; null means never. */
  required_above_kobo: number | null;
  /** False until a provider is set up: the app then says so plainly. */
  available: boolean;
}

export async function identityStatus(pool: pg.Pool, provider: IdentityProvider, userId: string): Promise<IdentityView> {
  const config = await configForUser(pool, userId);
  const row = await pool.query<{ id_check_status: IdStatus; id_checked_at: Date | null }>(
    'SELECT id_check_status, id_checked_at FROM user_identity WHERE user_id = $1',
    [userId],
  );
  return {
    status: row.rows[0]?.id_check_status ?? 'none',
    checked_at: row.rows[0]?.id_checked_at?.toISOString() ?? null,
    required_above_kobo: config.identity_check_min_kobo,
    available: provider.available,
  };
}

interface CheckInput {
  userId: string;
  idType: IdentityIdType;
  idNumber: string;
  nowMs: number;
}

/**
 * Runs one identity check. Only adults with an active account can ask. A
 * passed check is kept (asking again changes nothing). A provider failure or
 * timeout leaves the status as it was. Every attempt is audited without the
 * ID number.
 */
export async function checkIdentity(
  pool: pg.Pool,
  deps: { provider: IdentityProvider; payoutKey: Buffer },
  input: CheckInput,
): Promise<IdentityView> {
  const { provider } = deps;
  const actor = `user:${input.userId}`;
  const user = await pool.query<{ status: string; adult: boolean }>(
    `SELECT status, COALESCE(adult_from <= $2::date, false) AS adult FROM users WHERE id = $1`,
    [input.userId, new Date(input.nowMs).toISOString().slice(0, 10)],
  );
  const row = user.rows[0];
  if (!row?.adult) throw new AuthError('not_available', 403);
  if (row.status !== 'active') throw new AuthError('account_not_active', 409);

  const before = await identityStatus(pool, provider, input.userId);
  if (before.status === 'passed') return before;
  if (!provider.available) {
    await audit(pool, actor, input.userId, { outcome: 'not_available', provider: provider.name, id_type: input.idType });
    throw new AuthError('identity_unavailable', 503);
  }

  const legalName = await legalNameOf(pool, deps.payoutKey, input.userId);
  let result;
  try {
    result = await provider.check({ userId: input.userId, idType: input.idType, idNumber: input.idNumber, legalName });
  } catch {
    await audit(pool, actor, input.userId, { outcome: 'provider_error', provider: provider.name, id_type: input.idType });
    throw new AuthError('identity_provider_error', 502);
  }

  await withTransaction(pool, async (client) => {
    await client.query(
      `INSERT INTO user_identity (user_id, id_check_status, id_checked_at, updated_at)
       VALUES ($1, $2, CASE WHEN $2 = 'pending' THEN NULL ELSE now() END, now())
       ON CONFLICT (user_id) DO UPDATE SET id_check_status = EXCLUDED.id_check_status,
         id_checked_at = EXCLUDED.id_checked_at, updated_at = now()`,
      [input.userId, result.outcome],
    );
    await audit(client, actor, input.userId, {
      outcome: result.outcome,
      reason: result.reason ?? null,
      provider: provider.name,
      id_type: input.idType,
    });
  });
  return identityStatus(pool, provider, input.userId);
}

async function audit(db: pg.Pool | pg.PoolClient, actor: string, userId: string, after: object) {
  await writeAudit(db, { actor, action: 'identity_check', entity: 'user', entityId: userId, after });
}

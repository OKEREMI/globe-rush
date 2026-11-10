import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import { configForUser } from '../config/config.service.js';
import { forfeitRpInTransaction, readBalance } from '../ledger/ledger.service.js';
import { cancelUnsent, hasSentWithdrawal, toKobo, unsentWithdrawalRp } from '../payouts/withdrawals.service.js';
import { writeAudit } from '../staff/staff.service.js';

// Account deletion (decision S11, Google Play requirement, C12). Personal data
// is anonymised; ledger rows stay under the anonymous id for legal records.

/** What the delete screen shows before the player confirms. */
export async function deletionSummary(pool: pg.Pool, userId: string) {
  const config = await configForUser(pool, userId);
  const balance = await readBalance(pool, userId, 'RP');
  const availableKobo = toKobo(config, balance.available);
  const minimums = [config.min_payout.airtime, config.min_payout.bank].filter((m): m is number => m !== null);
  const lowest = minimums.length ? Math.min(...minimums) : null;
  return {
    available_rp: balance.available,
    pending_rp: balance.pending,
    available_kobo: availableKobo,
    /** Points in a withdrawal not yet sent: deleting returns them, then forfeits them. */
    unsent_withdrawal_rp: await unsentWithdrawalRp(pool, userId),
    min_payout_kobo: lowest,
    /** At or above the minimum: offer "Withdraw first" before deleting. */
    can_withdraw_first: availableKobo !== null && lowest !== null && availableKobo >= lowest,
    /** A payout already on its way makes deletion wait until it is paid or failed. */
    withdrawal_in_progress: await hasSentWithdrawal(pool, userId),
  };
}

/**
 * DELETE /v1/account. Waits while a payout is on its way; cancels unsent
 * withdrawals (points returned first); forfeits any remaining RP only after
 * the player acknowledged it; then anonymises personal data.
 */
export async function deleteAccount(pool: pg.Pool, input: { userId: string; acknowledgeForfeit: boolean }) {
  return withTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`wallet:${input.userId}`]);
    const user = await client.query<{ status: string }>('SELECT status FROM users WHERE id = $1 FOR UPDATE', [input.userId]);
    if (user.rows[0]?.status === 'deleted') throw new AuthError('already_deleted', 409);
    if (await hasSentWithdrawal(client, input.userId)) throw new AuthError('withdrawal_in_progress', 409);
    const actor = `user:${input.userId}`;
    const cancelled = await cancelUnsent(client, input.userId, actor);
    const balance = await readBalance(client, input.userId, 'RP');
    if (balance.available + balance.pending > 0 && !input.acknowledgeForfeit) {
      throw new AuthError('forfeit_not_acknowledged', 409);
    }
    const forfeited = await forfeitRpInTransaction(client, input.userId);

    await client.query(
      `UPDATE users SET phone_encrypted = NULL, phone_hash = NULL, phone_last4 = NULL, display_name = NULL, birth_year = NULL,
         birth_month = NULL, status = 'deleted'
       WHERE id = $1`,
      [input.userId],
    );
    await client.query(`UPDATE user_identity SET legal_name = NULL, updated_at = now() WHERE user_id = $1`, [input.userId]);
    await client.query(
      `UPDATE payout_destinations SET account_number = CASE WHEN method = 'bank' THEN '' END, resolved_name = NULL,
         status = 'removed'
       WHERE user_id = $1`,
      [input.userId],
    );
    await client.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [input.userId]);
    await writeAudit(client, {
      actor,
      action: 'delete',
      entity: 'user',
      entityId: input.userId,
      after: { cancelled_withdrawals: cancelled, forfeited_rp: forfeited },
    });
    return { deleted: true, forfeited_rp: forfeited, cancelled_withdrawals: cancelled };
  });
}

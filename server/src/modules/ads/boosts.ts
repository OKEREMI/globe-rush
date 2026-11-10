import type pg from 'pg';
import { AuthError } from '../auth/auth.errors.js';

type Db = pg.Pool | pg.PoolClient;

/** Boosts a player can spend when a Quick Round starts. */
export const ROUND_BOOSTS = ['plus_seconds', 'hint'] as const;
export type RoundBoost = (typeof ROUND_BOOSTS)[number];

/**
 * Spends one unused boost of each requested type on this seed. Spent at
 * start, so an abandoned round doesn't refund it. Throws `no_boost` if the
 * player doesn't hold one.
 */
export async function spendBoosts(
  client: pg.PoolClient,
  input: { userId: string; seed: string; types: RoundBoost[]; nowMs: number },
): Promise<RoundBoost[]> {
  const spent: RoundBoost[] = [];
  for (const type of new Set(input.types)) {
    const result = await client.query(
      `UPDATE boosts SET consumed_at = to_timestamp($4 / 1000.0), consumed_seed = $3
       WHERE id = (SELECT id FROM boosts
                   WHERE user_id = $1 AND type = $2 AND consumed_at IS NULL
                   ORDER BY granted_at LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING id`,
      [input.userId, type, input.seed, input.nowMs],
    );
    if (!result.rowCount) throw new AuthError('no_boost', 409);
    spent.push(type);
  }
  return spent;
}

/** What the server spent on a seed: the only boosts a round can claim. */
export async function boostsSpentOn(db: Db, seed: string): Promise<RoundBoost[]> {
  const result = await db.query<{ type: RoundBoost }>(
    `SELECT type FROM boosts WHERE consumed_seed = $1 ORDER BY type`,
    [seed],
  );
  return result.rows.map((row) => row.type);
}

/** The continue the server recorded for a seed, if play resumed. */
export async function continueOf(
  db: Db,
  seed: string,
): Promise<{ continuedAt: Date; offeredAt: Date } | null> {
  const result = await db.query<{ continued_at: Date | null; offered_at: Date }>(
    `SELECT continued_at, offered_at FROM round_continues WHERE seed = $1`,
    [seed],
  );
  const row = result.rows[0];
  return row?.continued_at ? { continuedAt: row.continued_at, offeredAt: row.offered_at } : null;
}

/** A submitted round can't continue any more: its open continue offer ends. */
export async function expireRoundOffers(db: Db, seed: string): Promise<void> {
  await db.query(
    `UPDATE ad_views SET status = 'expired', reject_reason = 'round_finished'
     WHERE seed = $1 AND status = 'issued'`,
    [seed],
  );
}

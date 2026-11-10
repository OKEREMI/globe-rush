import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';

type Db = pg.Pool | pg.PoolClient;

const DAY_MS = 86400000;

function utcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Why a streak save can't be offered now, or null when it can (decision G29):
 * exactly one UTC day missed (yesterday), a streak of 2 or more, today not yet
 * played, and no save in the last `streak_save_every_days` days.
 */
export async function streakSaveProblem(
  db: Db,
  userId: string,
  config: CountryConfig,
  nowMs: number,
): Promise<string | null> {
  const today = utcDate(nowMs);
  const dayBefore = utcDate(nowMs - 2 * DAY_MS);
  const streak = await db.query<{ current: number; last_played_date: string | null }>(
    `SELECT current, last_played_date::text FROM streaks WHERE user_id = $1`,
    [userId],
  );
  const row = streak.rows[0];
  if (!row || row.current < 2 || row.last_played_date !== dayBefore) return 'no_streak_to_save';
  const recent = await db.query(
    `SELECT 1 FROM streak_saves WHERE user_id = $1 AND day > $2::date - $3::int`,
    [userId, today, config.boost_rules.streak_save_every_days],
  );
  if (recent.rowCount) return 'streak_save_used_recently';
  return null;
}

/** The UTC day a streak save would keep: yesterday. */
export function dayToSave(nowMs: number): string {
  return utcDate(nowMs - DAY_MS);
}

/**
 * POST /v1/streak/save: spends a streak_save boost on yesterday. The saved day
 * keeps the streak alive but adds nothing to it and pays nothing (G29).
 */
export async function useStreakSave(
  pool: pg.Pool,
  input: { userId: string; config: CountryConfig; nowMs: number },
): Promise<{ current: number; longest: number; saved_day: string }> {
  return withTransaction(pool, async (client) => {
    await client.query('SELECT 1 FROM streaks WHERE user_id = $1 FOR UPDATE', [input.userId]);
    const problem = await streakSaveProblem(client, input.userId, input.config, input.nowMs);
    if (problem) throw new AuthError(problem, 409);
    const day = dayToSave(input.nowMs);
    const boost = await client.query<{ id: string }>(
      `UPDATE boosts SET consumed_at = to_timestamp($3 / 1000.0), consumed_day = $2
       WHERE id = (SELECT id FROM boosts
                   WHERE user_id = $1 AND type = 'streak_save' AND consumed_at IS NULL
                   ORDER BY granted_at LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING id`,
      [input.userId, day, input.nowMs],
    );
    const boostId = boost.rows[0]?.id;
    if (!boostId) throw new AuthError('no_boost', 409);
    await client.query(`INSERT INTO streak_saves (user_id, day, boost_id) VALUES ($1, $2, $3)`, [
      input.userId,
      day,
      boostId,
    ]);
    const streak = await client.query<{ current: number; longest: number }>(
      `UPDATE streaks SET last_played_date = $2 WHERE user_id = $1 RETURNING current, longest`,
      [input.userId, day],
    );
    return { ...streak.rows[0]!, saved_day: day };
  });
}

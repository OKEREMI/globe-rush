import type pg from 'pg';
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

import type pg from 'pg';

// Rewarded videos for the Metrics page, kept in their own file: no code that
// reads ad views may also touch the ledger (rule 1, ads.guard.test.ts).

/** Verified rewarded videos per local day, for one country. */
export async function rewardedViewsByDay(pool: pg.Pool, country: string, from: string, to: string): Promise<Map<string, number>> {
  const result = await pool.query<{ day: string; n: number }>(
    `SELECT v.local_day::text AS day, count(*)::int AS n
     FROM ad_views v JOIN users u ON u.id = v.user_id
     WHERE u.country = $1 AND v.status = 'verified' AND v.local_day BETWEEN $2::date AND $3::date
     GROUP BY v.local_day`,
    [country, from, to],
  );
  return new Map(result.rows.map((row) => [row.day, row.n]));
}

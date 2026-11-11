import type pg from 'pg';
import { guardrail } from '../payouts/finance.service.js';

// The console's first page: what happened today (Lagos day) and what needs a
// person. Counts only; no personal data.

/** Today's Lagos day as [start, end) timestamps, from the database clock. */
const TODAY = `(date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')`;

export async function overview(pool: pg.Pool, country: string, nowMs: number) {
  const today = await pool.query<{
    players_today: number;
    new_players_today: number;
    rounds_today: number;
    daily_today: number;
    rp_given_today: string | null;
    withdrawals_waiting: number;
    oldest_waiting_at: Date | null;
    paid_today: number;
    paid_today_kobo: string | null;
    open_risk_flags: number;
    held_or_paused: number;
    pending_adjustments: number;
  }>(
    `WITH day AS (SELECT ${TODAY} AS start)
     SELECT
       (SELECT count(DISTINCT p.user_id)::int FROM (
          SELECT r.user_id FROM rounds r, day WHERE r.server_received_at >= day.start
          UNION SELECT a.user_id FROM daily_attempts a, day WHERE a.submitted_at >= day.start
        ) p JOIN users u ON u.id = p.user_id WHERE u.country = $1) AS players_today,
       (SELECT count(*)::int FROM users u, day WHERE u.country = $1 AND u.created_at >= day.start) AS new_players_today,
       (SELECT count(*)::int FROM rounds r JOIN users u ON u.id = r.user_id, day
          WHERE u.country = $1 AND r.server_received_at >= day.start) AS rounds_today,
       (SELECT count(*)::int FROM daily_attempts a, day WHERE a.country = $1 AND a.submitted_at >= day.start) AS daily_today,
       (SELECT SUM(l.amount) FROM ledger_entries l JOIN users u ON u.id = l.user_id, day
          WHERE u.country = $1 AND l.currency = 'RP' AND l.amount > 0 AND l.reason <> 'reversal'
            AND l.created_at >= day.start) AS rp_given_today,
       (SELECT count(*)::int FROM withdrawals w JOIN users u ON u.id = w.user_id
          WHERE u.country = $1 AND w.status IN ('in_review', 'held')) AS withdrawals_waiting,
       (SELECT MIN(w.created_at) FROM withdrawals w JOIN users u ON u.id = w.user_id
          WHERE u.country = $1 AND w.status IN ('in_review', 'held')) AS oldest_waiting_at,
       (SELECT count(*)::int FROM withdrawals w JOIN users u ON u.id = w.user_id, day
          WHERE u.country = $1 AND w.status = 'paid' AND w.updated_at >= day.start) AS paid_today,
       (SELECT SUM(w.amount_kobo) FROM withdrawals w JOIN users u ON u.id = w.user_id, day
          WHERE u.country = $1 AND w.status = 'paid' AND w.updated_at >= day.start) AS paid_today_kobo,
       (SELECT count(*)::int FROM risk_flags f JOIN users u ON u.id = f.user_id
          WHERE u.country = $1 AND f.resolved_at IS NULL) AS open_risk_flags,
       (SELECT count(*)::int FROM users u WHERE u.country = $1 AND u.risk_state <> 'ok') AS held_or_paused,
       (SELECT count(*)::int FROM adjustment_requests WHERE status = 'pending') AS pending_adjustments`,
    [country],
  );
  const pools = await pool.query(
    `SELECT p.id, p.title, s.name AS sponsor, p.total_rp, p.period_end
     FROM prize_pools p JOIN sponsors s ON s.id = p.sponsor_id
     WHERE p.country = $1 AND p.status = 'live' ORDER BY p.period_end LIMIT 5`,
    [country],
  );
  const live = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM prize_pools WHERE country = $1 AND status = 'live'`,
    [country],
  );
  const row = today.rows[0]!;
  const limit = await guardrail(pool, country, nowMs);
  return {
    country,
    players_today: row.players_today,
    new_players_today: row.new_players_today,
    rounds_today: row.rounds_today,
    daily_today: row.daily_today,
    rp_given_today: Number(row.rp_given_today ?? 0),
    withdrawals_waiting: row.withdrawals_waiting,
    oldest_waiting_at: row.oldest_waiting_at,
    paid_today: row.paid_today,
    paid_today_kobo: Number(row.paid_today_kobo ?? 0),
    open_risk_flags: row.open_risk_flags,
    /** Players on hold or paused by the risk score, waiting for a reviewer (M6). */
    held_or_paused: row.held_or_paused,
    pending_adjustments: row.pending_adjustments,
    month: limit,
    /** Share of the 40% limit already used this month, 0 to 100+ (null with no ad income). */
    limit_used_pct: limit.limitKobo > 0 ? Math.round((limit.payoutsKobo / limit.limitKobo) * 1000) / 10 : null,
    live_pools: live.rows[0]!.n,
    pools_ending: pools.rows,
  };
}

import type pg from 'pg';
import { getLiveConfig } from '../config/config.service.js';
import { financeRange, financeSummary } from '../payouts/finance.service.js';
import { rewardedViewsByDay } from './metrics.ads.js';

// Daily metrics for the console (M7b step 6, prompt 20; docs/analytics-plan.md).
// First-party only: everything is read from our own tables. Money figures
// come from server records (ad callbacks, the ledger, withdrawals, ad income
// entered by staff), never from events the app sends. Days are the
// country's local days (Africa/Lagos for Nigeria).

/** RP a player earned (not corrections, reversals or withdrawals). */
const EARNED = `('round', 'streak', 'challenge', 'prize_award', 'sponsor_view', 'offer', 'referral')`;

/**
 * Players active on a day: an app event received by our server, or a
 * verified round. Rounds count even when the app could not send its events.
 */
const ACTIVE_SQL = `
  SELECT e.user_id, (e.received_at AT TIME ZONE $4)::date AS day
  FROM analytics_events e JOIN users u ON u.id = e.user_id
  WHERE u.country = $1 AND e.received_at >= $2::date - 1 AND e.received_at < $3::date + 2
  UNION
  SELECT r.user_id, (r.server_received_at AT TIME ZONE $4)::date
  FROM rounds r JOIN users u ON u.id = r.user_id
  WHERE u.country = $1 AND r.status = 'verified' AND r.server_received_at >= $2::date - 1 AND r.server_received_at < $3::date + 2`;

export interface MetricsDay {
  day: string;
  active_players: number;
  new_players: number;
  rounds: number;
  rewarded_views: number;
  rp_earned: number;
  ad_income_kobo: number;
  sponsor_kobo: number;
  payouts_kobo: number;
  /** Ad income per active player, in kobo; null without ad income or players. */
  ad_income_per_active_kobo: number | null;
  referrals_joined: number;
  referrals_qualified: number;
  referrals_blocked: number;
}

export interface MetricsCohort {
  cohort: string;
  players: number;
  d1: number;
  d7: number;
  d30: number;
  /** Players of this cohort who have never asked for a withdrawal (as of today). */
  never_withdrew: number;
  d30_never_withdrew: number;
  /** False while day 30 has not happened yet for this cohort. */
  d30_complete: boolean;
}

/** Basis points (10000 = 100%), or null when the bottom is 0. */
function bp(top: number, bottom: number): number | null {
  return bottom > 0 ? Math.round((top / bottom) * 10000) : null;
}

export async function dailyMetrics(pool: pg.Pool, country: string, nowMs: number, range: { from?: string; to?: string } = {}) {
  const { from, to } = financeRange(nowMs, range);
  const timezone = (await getLiveConfig(pool, country))?.config.timezone ?? 'Africa/Lagos';
  const today = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: timezone });

  const players = await pool.query<
    Omit<MetricsDay, 'rewarded_views' | 'ad_income_kobo' | 'sponsor_kobo' | 'payouts_kobo' | 'ad_income_per_active_kobo'>
  >(
    `WITH days AS (SELECT generate_series($2::date, $3::date, '1 day')::date AS day),
          active AS (${ACTIVE_SQL})
     SELECT d.day::text,
       (SELECT count(DISTINCT a.user_id) FROM active a WHERE a.day = d.day)::int AS active_players,
       (SELECT count(*) FROM users u WHERE u.country = $1 AND (u.created_at AT TIME ZONE $4)::date = d.day)::int AS new_players,
       (SELECT count(*) FROM rounds r JOIN users u ON u.id = r.user_id
          WHERE u.country = $1 AND r.status = 'verified' AND (r.server_received_at AT TIME ZONE $4)::date = d.day)::int AS rounds,
       COALESCE((SELECT SUM(l.amount) FROM ledger_entries l JOIN users u ON u.id = l.user_id
          WHERE u.country = $1 AND l.currency = 'RP' AND l.amount > 0 AND l.reason IN ${EARNED}
            AND (l.created_at AT TIME ZONE $4)::date = d.day), 0)::int AS rp_earned,
       (SELECT count(*) FROM referrals f JOIN users u ON u.id = f.referred_id
          WHERE u.country = $1 AND (f.created_at AT TIME ZONE $4)::date = d.day)::int AS referrals_joined,
       (SELECT count(*) FROM referrals f JOIN users u ON u.id = f.referred_id
          WHERE u.country = $1 AND f.qualified_at IS NOT NULL AND (f.qualified_at AT TIME ZONE $4)::date = d.day)::int AS referrals_qualified,
       (SELECT count(*) FROM referrals f JOIN users u ON u.id = f.referred_id
          WHERE u.country = $1 AND f.status = 'blocked' AND (f.created_at AT TIME ZONE $4)::date = d.day)::int AS referrals_blocked
     FROM days d ORDER BY d.day DESC`,
    [country, from, to, timezone],
  );
  // Ad income, sponsor money and payouts: the same figures as Money in and out.
  const money = new Map((await financeSummary(pool, country, nowMs, { from, to })).days.map((d) => [d.day, d]));
  const views = await rewardedViewsByDay(pool, country, from, to);
  const days: MetricsDay[] = players.rows.map((row) => {
    const m = money.get(row.day);
    const adIncome = Number(m?.ad_income_kobo ?? 0);
    return {
      ...row,
      rewarded_views: views.get(row.day) ?? 0,
      ad_income_kobo: adIncome,
      sponsor_kobo: Number(m?.sponsor_kobo ?? 0),
      payouts_kobo: Number(m?.payouts_kobo ?? 0),
      ad_income_per_active_kobo: adIncome > 0 && row.active_players > 0 ? Math.round(adIncome / row.active_players) : null,
    };
  });

  const cohorts = await pool.query<Omit<MetricsCohort, 'd30_complete'>>(
    `WITH cohort AS (
       SELECT u.id, (u.created_at AT TIME ZONE $4)::date AS cohort,
              NOT EXISTS (SELECT 1 FROM withdrawals w WHERE w.user_id = u.id) AS never_withdrew
       FROM users u WHERE u.country = $1 AND (u.created_at AT TIME ZONE $4)::date BETWEEN $2::date AND $3::date
     ), seen AS (
       SELECT e.user_id, (e.received_at AT TIME ZONE $4)::date AS day FROM analytics_events e WHERE e.user_id IN (SELECT id FROM cohort)
       UNION
       SELECT r.user_id, (r.server_received_at AT TIME ZONE $4)::date FROM rounds r
       WHERE r.status = 'verified' AND r.user_id IN (SELECT id FROM cohort)
     )
     SELECT c.cohort::text,
       count(DISTINCT c.id)::int AS players,
       count(DISTINCT s.user_id) FILTER (WHERE s.day = c.cohort + 1)::int AS d1,
       count(DISTINCT s.user_id) FILTER (WHERE s.day = c.cohort + 7)::int AS d7,
       count(DISTINCT s.user_id) FILTER (WHERE s.day = c.cohort + 30)::int AS d30,
       count(DISTINCT c.id) FILTER (WHERE c.never_withdrew)::int AS never_withdrew,
       count(DISTINCT s.user_id) FILTER (WHERE s.day = c.cohort + 30 AND c.never_withdrew)::int AS d30_never_withdrew
     FROM cohort c LEFT JOIN seen s ON s.user_id = c.id
     GROUP BY c.cohort ORDER BY c.cohort DESC`,
    [country, from, to, timezone],
  );
  const cohortRows: MetricsCohort[] = cohorts.rows.map((c) => ({
    ...c,
    d30_complete: Date.parse(`${c.cohort}T00:00:00Z`) + 30 * 86400_000 <= Date.parse(`${today}T00:00:00Z`),
  }));

  const sum = (key: keyof MetricsDay) => days.reduce((total, d) => total + Number(d[key] ?? 0), 0);
  const adIncome = sum('ad_income_kobo');
  const payouts = sum('payouts_kobo');
  const joined = sum('referrals_joined');
  const playerDays = sum('active_players');
  const complete = cohortRows.filter((c) => c.d30_complete);
  const totals = {
    ad_income_kobo: adIncome,
    sponsor_kobo: sum('sponsor_kobo'),
    payouts_kobo: payouts,
    /** Payouts ÷ ad income for the period; the guardrail is 40% (4000 bp). Sponsor money is separate. */
    payout_ratio_bp: bp(payouts, adIncome),
    ad_income_per_active_day_kobo: playerDays > 0 && adIncome > 0 ? Math.round(adIncome / playerDays) : null,
    rewarded_views_per_active_day_x100: playerDays > 0 ? Math.round((sum('rewarded_views') / playerDays) * 100) : null,
    referral_qualified_bp: bp(sum('referrals_qualified'), joined),
    referral_blocked_bp: bp(sum('referrals_blocked'), joined),
    d1_bp: bp(cohortRows.reduce((t, c) => t + c.d1, 0), cohortRows.reduce((t, c) => t + c.players, 0)),
    d30_bp: bp(complete.reduce((t, c) => t + c.d30, 0), complete.reduce((t, c) => t + c.players, 0)),
    d30_never_withdrew_bp: bp(
      complete.reduce((t, c) => t + c.d30_never_withdrew, 0),
      complete.reduce((t, c) => t + c.never_withdrew, 0),
    ),
    /** The ad-free pass is a later phase (flag ad_free_pass): nothing to measure in v1. */
    ad_free_pass: 'not_in_v1' as const,
  };
  return { country, timezone, from, to, totals, days, cohorts: cohortRows };
}

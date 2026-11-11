import type pg from 'pg';
import type { CountryConfig } from '../config/config.schema.js';
import { raiseFlagOnce } from './risk.service.js';

// Fair-play checks on how a player plays (docs/puzzle-spec.md, M6 step 2).
// They raise flags for a person to review; they never reject a round or
// take anything away by themselves.

type Db = pg.Pool | pg.PoolClient;
type PlayChecks = CountryConfig['risk']['play'];

interface StoredMove {
  shown_ms: number;
  answered_ms: number;
}

/** How long each answer took, in milliseconds. */
export function reactionTimes(moves: readonly StoredMove[]): number[] {
  return moves.map((m) => m.answered_ms - m.shown_ms).filter((ms) => Number.isFinite(ms) && ms >= 0);
}

/** Spread of the answer times as a share of their average, in basis points (10000 = 100%). */
export function variationBp(times: readonly number[]): number {
  if (times.length < 2) return 10000;
  const mean = times.reduce((sum, t) => sum + t, 0) / times.length;
  if (mean <= 0) return 0;
  const variance = times.reduce((sum, t) => sum + (t - mean) ** 2, 0) / (times.length - 1);
  return Math.round((Math.sqrt(variance) / mean) * 10000);
}

/**
 * Robotic timing: across the last few verified rounds, answer times that are
 * almost all the same. People vary a lot (often 30% or more); a script with a
 * fixed delay barely varies.
 */
export async function checkRoboticTiming(db: Db, userId: string, checks: PlayChecks): Promise<boolean> {
  const recent = await db.query<{ moves: StoredMove[] }>(
    `SELECT moves FROM rounds WHERE user_id = $1 AND status = 'verified' ORDER BY server_received_at DESC LIMIT $2`,
    [userId, checks.robotic_rounds],
  );
  const times = recent.rows.flatMap((row) => reactionTimes(row.moves ?? []));
  if (times.length < checks.robotic_min_moves) return false;
  const variation = variationBp(times);
  if (variation >= checks.robotic_max_variation_bp) return false;
  const percent = (variation / 100).toFixed(1);
  await raiseFlagOnce(db, {
    userId,
    signal: 'robotic_timing',
    reasons: [
      `Answer times over the last ${recent.rows.length} rounds hardly vary (${percent}% spread over ${times.length} answers; people usually vary 30% or more).`,
    ],
    details: { variation_bp: variation, answers: times.length, rounds: recent.rows.length },
  });
  return true;
}

/**
 * Impossible streak: a score far above the player's own best and in the top
 * 0.1% of all recent rounds. Holds prizes until a person looks.
 */
export async function checkImpossibleScore(
  db: Db,
  input: { userId: string; score: number; previousBest: number; checks: PlayChecks },
): Promise<boolean> {
  const { checks } = input;
  if (input.previousBest <= 0 || input.score * 100 < input.previousBest * checks.impossible_vs_best_x100) return false;
  const history = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM rounds WHERE user_id = $1 AND status = 'verified'`,
    [input.userId],
  );
  // The round just stored is in this count; the history is the rounds before it.
  if (history.rows[0]!.n - 1 < checks.impossible_min_history) return false;
  const population = await db.query<{ n: number; top: number | null }>(
    `SELECT count(*)::int AS n, percentile_disc($1::float8) WITHIN GROUP (ORDER BY server_score) AS top
     FROM rounds WHERE status = 'verified' AND server_received_at > now() - interval '30 days'`,
    [checks.impossible_percentile_bp / 10000],
  );
  const { n, top } = population.rows[0]!;
  if (n < checks.impossible_min_population || top === null || input.score < top) return false;
  await raiseFlagOnce(db, {
    userId: input.userId,
    signal: 'impossible_streak',
    reasons: [
      `Scored ${input.score}, ${(input.score / input.previousBest).toFixed(1)} times their previous best of ${input.previousBest}, and in the top ${((10000 - checks.impossible_percentile_bp) / 100).toFixed(1)}% of all rounds in 30 days.`,
    ],
    details: { score: input.score, previous_best: input.previousBest, top_score: top, population: n },
  });
  return true;
}

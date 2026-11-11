import { createHash, randomBytes } from 'node:crypto';
import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';
import { getLiveConfig, toCreditPolicy } from '../config/config.service.js';
import { creditInTransaction } from '../ledger/ledger.service.js';
import { advanceChallenges, canEarnRp } from './challenges.service.js';
import { InvalidMoveError, type Move } from './generators/v1/index.js';
import { rankTimeMs, replayDaily, type DailyReplay, type GridMark } from './daily-scoring.js';
import { dailyRankOf, utcDateOf } from './leaderboards.service.js';
import { SUPPORTED_GENERATOR, latestRules, rulesByVersion } from './rules.service.js';
import type { PuzzleRules } from './rules.types.js';
import { configForUser } from './rounds.service.js';
import { advanceReferral } from '../referrals/referrals.service.js';

type Db = pg.Pool | pg.PoolClient;

const DAY_MS = 86400000;
const DEFAULT_COUNTRY = 'NG';

function addDays(date: string, days: number): string {
  return utcDateOf(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}

function secondsToReset(nowMs: number): number {
  return Math.ceil((Date.parse(`${addDays(utcDateOf(nowMs), 1)}T00:00:00Z`) - nowMs) / 1000);
}

interface PuzzleRow {
  date: string;
  number: number;
  seed: string;
  generator: number;
  rules_version: number;
}

const PUZZLE_COLUMNS = 'date::text, number, seed, generator, rules_version';

async function puzzleFor(db: Db, date: string): Promise<PuzzleRow | null> {
  const result = await db.query<PuzzleRow>(
    `SELECT ${PUZZLE_COLUMNS} FROM daily_puzzles WHERE date = $1`,
    [date],
  );
  return result.rows[0] ?? null;
}

/** Safe to run at any time: only missing days are created. */
export async function ensureDailyPuzzles(pool: pg.Pool, nowMs: number): Promise<void> {
  const live = await getLiveConfig(pool, DEFAULT_COUNTRY);
  const daysAhead = live?.config.daily.days_ahead ?? 7;
  await withTransaction(pool, async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('daily_puzzles'))`);
    const rules = await latestRules(client, SUPPORTED_GENERATOR);
    const today = utcDateOf(nowMs);
    for (let offset = 0; offset <= daysAhead; offset += 1) {
      await client.query(
        `INSERT INTO daily_puzzles (date, number, seed, generator, rules_version)
         SELECT $1, COALESCE(MAX(number), 0) + 1, $2, $3, $4 FROM daily_puzzles
         ON CONFLICT (date) DO NOTHING`,
        [addDays(today, offset), randomBytes(8).toString('hex'), rules.generator, rules.rules_version],
      );
    }
  });
}

async function requirePuzzle(pool: pg.Pool, date: string, nowMs: number): Promise<PuzzleRow> {
  const found = await puzzleFor(pool, date);
  if (found) return found;
  await ensureDailyPuzzles(pool, nowMs);
  return (await puzzleFor(pool, date))!;
}

interface AttemptRow {
  status: 'open' | 'finished' | 'rejected' | 'expired';
  started_at: Date;
  reject_reason: string | null;
  payload_hash: string | null;
  time_ms: number | null;
  rank_time_ms: number | null;
  correct: number | null;
  wrong: number | null;
  grid: GridMark[] | null;
  xp: number;
}

async function attemptFor(db: Db, userId: string, date: string, lock = false) {
  const result = await db.query<AttemptRow>(
    `SELECT status, started_at, reject_reason, payload_hash, time_ms, rank_time_ms, correct, wrong, grid, xp
     FROM daily_attempts WHERE user_id = $1 AND date = $2 ${lock ? 'FOR UPDATE' : ''}`,
    [userId, date],
  );
  return result.rows[0] ?? null;
}

interface StreakRow {
  current: number;
  longest: number;
  last_played_date: string | null;
}

export async function streakFor(db: Db, userId: string, lock = false): Promise<StreakRow> {
  const result = await db.query<StreakRow>(
    `SELECT current, longest, last_played_date::text FROM streaks WHERE user_id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [userId],
  );
  return result.rows[0] ?? { current: 0, longest: 0, last_played_date: null };
}

/** A streak shows as 0 once a whole UTC day has been missed. */
export function visibleStreak(streak: StreakRow, today: string) {
  const alive =
    streak.last_played_date === today || streak.last_played_date === addDays(today, -1);
  return { current: alive ? streak.current : 0, longest: streak.longest };
}

function attemptResult(attempt: AttemptRow) {
  return {
    status: attempt.status,
    reason: attempt.reject_reason ?? undefined,
    time_ms: attempt.time_ms,
    rank_time_ms: attempt.rank_time_ms,
    correct: attempt.correct,
    wrong: attempt.wrong,
    grid: attempt.grid,
    xp: attempt.xp,
  };
}

function statusLabel(attempt: AttemptRow | null): string {
  if (!attempt) return 'available';
  return attempt.status === 'open' ? 'in_progress' : attempt.status;
}

export async function getToday(pool: pg.Pool, input: { userId: string; nowMs: number }) {
  const date = utcDateOf(input.nowMs);
  const puzzle = await requirePuzzle(pool, date, input.nowMs);
  const attempt = await attemptFor(pool, input.userId, date);
  const done = attempt && attempt.status !== 'open';
  return {
    date,
    number: puzzle.number,
    status: statusLabel(attempt),
    seconds_to_reset: secondsToReset(input.nowMs),
    streak: visibleStreak(await streakFor(pool, input.userId), date),
    result: done ? attemptResult(attempt) : null,
    rank: attempt?.status === 'finished' ? await dailyRankOf(pool, input.userId, input.nowMs) : null,
  };
}

export async function startDaily(
  pool: pg.Pool,
  input: { userId: string; generator: number; nowMs: number },
) {
  const { userId, nowMs } = input;
  const config = await configForUser(pool, userId);
  if (input.generator < config.min_generator_version) throw new AuthError('update_required', 426);
  const date = utcDateOf(nowMs);
  const puzzle = await requirePuzzle(pool, date, nowMs);
  if (puzzle.generator > input.generator) throw new AuthError('update_required', 426);
  const country = await pool.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [
    userId,
  ]);
  await pool.query(
    `INSERT INTO daily_attempts (user_id, date, country, started_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING`,
    [userId, date, country.rows[0]!.country, new Date(nowMs)],
  );
  const attempt = (await attemptFor(pool, userId, date))!;
  if (attempt.status !== 'open') throw new AuthError('already_played', 409);
  return {
    date,
    number: puzzle.number,
    seed: puzzle.seed,
    generator: puzzle.generator,
    rules_version: puzzle.rules_version,
    rules: (await rulesByVersion(pool, puzzle.rules_version)).rules,
    elapsed_ms: nowMs - attempt.started_at.getTime(),
  };
}

interface DailyOutcome {
  status: string;
  reason?: string;
  time_ms?: number | null;
  rank_time_ms?: number | null;
  correct?: number | null;
  wrong?: number | null;
  grid: GridMark[] | null;
  xp: number;
  streak?: { current: number; longest: number };
}

export interface DailySubmission {
  date: string;
  moves: Move[];
  boosts_used?: string[];
}

function payloadHash(submission: DailySubmission): string {
  return createHash('sha256')
    .update(JSON.stringify({ moves: submission.moves, boosts_used: submission.boosts_used ?? [] }))
    .digest('hex');
}

function timingProblem(
  moves: Move[],
  replay: DailyReplay,
  rules: PuzzleRules,
  minReactionMs: number,
): string | null {
  for (const [index, move] of moves.entries()) {
    if (move.answered_ms - move.shown_ms < minReactionMs) return 'reaction_time';
    if (index > 0) {
      const earliest =
        moves[index - 1]!.answered_ms + (replay.items[index - 1] ? 0 : rules.round.wrong_lockout_ms);
      if (move.shown_ms < earliest) return 'timing_order';
    }
  }
  return null;
}

/**
 * The phone's time counts only if it is close to what the server saw. A phone
 * that thinks for ten minutes and reports forty seconds is ranked on the
 * server's time instead; one claiming longer than the server saw is rejected.
 */
function effectiveTime(reported: number, serverElapsed: number, config: CountryConfig) {
  if (reported > serverElapsed + config.fair_play.round_tolerance_ms) return null;
  return serverElapsed - reported <= config.daily.time_slack_ms ? reported : serverElapsed;
}

async function applyStreak(
  client: pg.PoolClient,
  input: { userId: string; date: string; config: CountryConfig; nowMs: number },
): Promise<{ current: number; longest: number }> {
  const { userId, date, config } = input;
  const previous = await streakFor(client, userId, true);
  if (previous.last_played_date === date) {
    return { current: previous.current, longest: previous.longest };
  }
  const continued = previous.last_played_date === addDays(date, -1);
  const current = continued ? previous.current + 1 : 1;
  const longest = Math.max(previous.longest, current);
  await client.query(
    `INSERT INTO streaks (user_id, current, longest, last_played_date) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE
       SET current = EXCLUDED.current, longest = EXCLUDED.longest,
           last_played_date = EXCLUDED.last_played_date`,
    [userId, current, longest, date],
  );
  const { streak_xp, streak_xp_max_days, streak_rp, streak_rp_min_days } = config.rewards;
  const shared = {
    userId,
    reason: 'streak',
    refType: 'streak',
    refId: `${userId}:${date}`,
    policy: toCreditPolicy(config),
  } as const;
  const xp = (streak_xp ?? 0) * Math.min(current, streak_xp_max_days ?? current);
  if (xp > 0) await creditInTransaction(client, { ...shared, currency: 'XP', amount: xp });
  if (streak_rp && current >= (streak_rp_min_days ?? 1) && (await canEarnRp(client, userId, input.nowMs))) {
    await creditInTransaction(client, { ...shared, currency: 'RP', amount: streak_rp });
  }
  return { current, longest };
}

function bestComboOf(items: boolean[]): number {
  let best = 0;
  let run = 0;
  for (const right of items) {
    run = right ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function verdictOf(
  puzzle: PuzzleRow,
  submission: DailySubmission,
  rules: PuzzleRules,
  config: CountryConfig,
): { reason: string } | { replay: DailyReplay } {
  if ((submission.boosts_used ?? []).length > 0) return { reason: 'boost_not_available' };
  if (submission.moves.length !== rules.daily!.items) return { reason: 'invalid_moves' };
  let replay: DailyReplay;
  try {
    replay = replayDaily(puzzle.seed, submission.moves, rules);
  } catch (error) {
    if (error instanceof InvalidMoveError) return { reason: 'invalid_moves' };
    throw error;
  }
  const problem = timingProblem(submission.moves, replay, rules, config.fair_play.min_reaction_ms);
  return problem ? { reason: problem } : { replay };
}

async function closeAttempt(
  client: pg.PoolClient,
  input: { userId: string; date: string; status: string; reason?: string; hash: string; nowMs: number },
) {
  await client.query(
    `UPDATE daily_attempts SET status = $3, reject_reason = $4, payload_hash = $5, submitted_at = $6
     WHERE user_id = $1 AND date = $2`,
    [input.userId, input.date, input.status, input.reason ?? null, input.hash, new Date(input.nowMs)],
  );
}

async function acceptAttempt(
  client: pg.PoolClient,
  input: {
    userId: string;
    date: string;
    submission: DailySubmission;
    replay: DailyReplay;
    rankTime: number;
    time: number;
    hash: string;
    config: CountryConfig;
    nowMs: number;
  },
) {
  const { userId, date, replay, config } = input;
  const { daily_xp_base, daily_xp_per_correct } = config.rewards;
  const xp = (daily_xp_base ?? 0) + (daily_xp_per_correct ?? 0) * replay.correct;
  await client.query(
    `UPDATE daily_attempts
     SET status = 'finished', submitted_at = $3, moves = $4, payload_hash = $5, time_ms = $6,
         rank_time_ms = $7, correct = $8, wrong = $9, grid = $10, xp = $11
     WHERE user_id = $1 AND date = $2`,
    [
      userId, date, new Date(input.nowMs), JSON.stringify(input.submission.moves), input.hash,
      input.time, input.rankTime, replay.correct, replay.wrong, JSON.stringify(replay.grid), xp,
    ],
  );
  if (xp > 0) {
    await creditInTransaction(client, {
      userId,
      currency: 'XP',
      amount: xp,
      reason: 'round',
      refType: 'round',
      refId: `daily:${userId}:${date}`,
      policy: toCreditPolicy(config),
    });
  }
  const streak = await applyStreak(client, { userId, date, config, nowMs: input.nowMs });
  await advanceChallenges(client, {
    userId,
    config,
    nowMs: input.nowMs,
    event: {
      rounds: 1,
      correct: replay.correct,
      bestCombo: bestComboOf(replay.items),
      stars: 0,
      finishedDaily: true,
    },
  });
  await advanceReferral(client, userId, input.nowMs);
  return streak;
}

export async function submitDaily(
  pool: pg.Pool,
  input: { userId: string; submission: DailySubmission; nowMs: number },
) {
  const { userId, submission, nowMs } = input;
  const { date } = submission;
  const config = await configForUser(pool, userId);
  const puzzle = await puzzleFor(pool, date);
  if (!puzzle) throw new AuthError('not_started', 409);
  const hash = payloadHash(submission);
  const rules = (await rulesByVersion(pool, puzzle.rules_version)).rules;

  const outcome = await withTransaction<DailyOutcome>(pool, async (client) => {
    const attempt = await attemptFor(client, userId, date, true);
    if (!attempt) throw new AuthError('not_started', 409);
    if (attempt.status !== 'open') {
      if (attempt.payload_hash !== hash) throw new AuthError('already_played', 409);
      return { ...attemptResult(attempt), streak: visibleStreak(await streakFor(client, userId), date) };
    }
    const deadline = Date.parse(`${addDays(date, 1)}T00:00:00Z`) + config.daily.grace_ms;
    if (nowMs > deadline) {
      await closeAttempt(client, { userId, date, status: 'expired', hash, nowMs });
      return { status: 'expired', xp: 0, grid: null };
    }
    const reject = async (reason: string): Promise<DailyOutcome> => {
      await closeAttempt(client, { userId, date, status: 'rejected', reason, hash, nowMs });
      return { status: 'rejected', reason, xp: 0, grid: null };
    };
    const verdict = verdictOf(puzzle, submission, rules, config);
    if ('reason' in verdict) return reject(verdict.reason);
    const { replay } = verdict;
    const time = effectiveTime(replay.time_ms, nowMs - attempt.started_at.getTime(), config);
    if (time === null) return reject('server_elapsed');
    const rankTime = rankTimeMs(time, replay.wrong, rules);
    const streak = await acceptAttempt(client, {
      userId, date, submission, replay, rankTime, time, hash, config, nowMs,
    });
    return {
      status: 'finished',
      time_ms: time,
      rank_time_ms: rankTime,
      correct: replay.correct,
      wrong: replay.wrong,
      grid: replay.grid,
      xp: Number(replay.correct * (config.rewards.daily_xp_per_correct ?? 0) + (config.rewards.daily_xp_base ?? 0)),
      streak,
    };
  });
  return {
    date,
    number: puzzle.number,
    ...outcome,
    rank: outcome.status === 'finished' ? await dailyRankOf(pool, userId, nowMs) : null,
  };
}

/** Admin only. Today and past days can never change. */
export async function replaceDailyPuzzle(
  pool: pg.Pool,
  input: { date: string; actor: string; nowMs: number },
) {
  if (input.date <= utcDateOf(input.nowMs)) throw new AuthError('daily_locked', 409);
  return withTransaction(pool, async (client) => {
    const before = await puzzleFor(client, input.date);
    if (!before) throw new AuthError('not_found', 404);
    const seed = randomBytes(8).toString('hex');
    await client.query('UPDATE daily_puzzles SET seed = $2, replaced_by = $3 WHERE date = $1', [
      input.date,
      seed,
      input.actor,
    ]);
    await client.query(
      `INSERT INTO audit_log (actor, action, entity, entity_id, before, after)
       VALUES ($1, 'daily.replace', 'daily_puzzle', $2, $3, $4)`,
      [input.actor, input.date, { seed: before.seed }, { seed }],
    );
    return { ...before, seed };
  });
}

export async function upcomingPuzzles(pool: pg.Pool, nowMs: number) {
  await ensureDailyPuzzles(pool, nowMs);
  const result = await pool.query<PuzzleRow>(
    `SELECT ${PUZZLE_COLUMNS} FROM daily_puzzles WHERE date >= $1 ORDER BY date`,
    [utcDateOf(nowMs)],
  );
  return result.rows;
}

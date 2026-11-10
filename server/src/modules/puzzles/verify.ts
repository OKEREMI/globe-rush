import { InvalidMoveError, type Move } from './generators/v1/index.js';
import { judgeLives, type LivesRules } from './lives.js';
import { replayRound, type ReplayResult } from './scoring.js';
import type { PuzzleRules, PuzzleType } from './rules.types.js';

export interface VerifyContext {
  seed: string;
  type: PuzzleType;
  startLevel: number;
  offline: boolean;
  issuedAtMs: number;
  nowMs: number;
  rules: PuzzleRules;
  minReactionMs: number;
  toleranceMs: number;
  clockToleranceMs: number;
  /** 60 s, or 70 s when a +10 seconds boost was spent on this seed. */
  roundMs: number;
  lives: LivesRules;
  /** Boost types the server spent on this seed. The app's claim is never trusted. */
  boostsSpent: string[];
}

export interface Submission {
  seed: string;
  moves: Move[];
  boosts_used?: string[];
  device_started_ms?: number;
  device_ended_ms?: number;
  monotonic_ms?: number;
}

export interface Accepted {
  result: ReplayResult;
  gameOverMove: number | null;
  resumeAt: number | null;
  /** What counts for RP and prize rank: the score up to Game Over on a continued round. */
  rankedScore: number;
  rankedCorrect: number;
  /** Stats of the same moves, for challenges (which can pay RP). */
  rankedAccuracyBp: number;
  rankedBestCombo: number;
}

function longestRun(items: readonly { correct: boolean }[]): number {
  let best = 0;
  let run = 0;
  for (const item of items) {
    run = item.correct ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

export type Verdict = { reason: string } | Accepted;

function timingProblem(moves: Move[], ctx: VerifyContext, replay: ReplayResult): string | null {
  const { wrong_lockout_ms } = ctx.rules.round;
  for (const [index, move] of moves.entries()) {
    if (move.answered_ms - move.shown_ms < ctx.minReactionMs) return 'reaction_time';
    if (index > 0) {
      const earliest =
        moves[index - 1]!.answered_ms + (replay.items[index - 1]!.correct ? 0 : wrong_lockout_ms);
      if (move.shown_ms < earliest) return 'timing_order';
    }
  }
  const last = moves[moves.length - 1];
  if (last && last.answered_ms > ctx.roundMs + ctx.toleranceMs) return 'round_length';
  if (last && !ctx.offline && last.answered_ms > ctx.nowMs - ctx.issuedAtMs + ctx.toleranceMs) {
    return 'server_elapsed';
  }
  return null;
}

/** Offline rounds carry both clocks; if they disagree, the device clock was moved. */
function offlineClockProblem(submission: Submission, ctx: VerifyContext): string | null {
  const { device_started_ms: started, device_ended_ms: ended, monotonic_ms: monotonic } = submission;
  if (started === undefined || ended === undefined || monotonic === undefined) {
    return 'offline_clock';
  }
  const tolerance = ctx.clockToleranceMs;
  const clocksAgree = Math.abs(ended - started - monotonic) <= tolerance;
  const afterIssue = started >= ctx.issuedAtMs - tolerance;
  const notInFuture = ended <= ctx.nowMs + tolerance;
  return clocksAgree && afterIssue && notInFuture ? null : 'offline_clock';
}

/** Rebuilds the round from its seed and moves, then applies the fair-play checks. */
export function verifyRound(submission: Submission, ctx: VerifyContext): Verdict {
  const claimed = submission.boosts_used ?? [];
  if (claimed.some((boost) => !ctx.boostsSpent.includes(boost))) return { reason: 'boost_not_available' };
  const hinted = submission.moves.filter((move) => move.hinted).length;
  const hintsAllowed = ctx.boostsSpent.filter((boost) => boost === 'hint').length;
  if (hinted > hintsAllowed) return { reason: 'hint_not_available' };
  if (submission.moves.length > ctx.rules.round.max_items) return { reason: 'too_many_items' };
  if (ctx.offline) {
    const problem = offlineClockProblem(submission, ctx);
    if (problem) return { reason: problem };
  }
  const replay = (comboResetAt: number | null): ReplayResult =>
    replayRound(
      {
        seed: ctx.seed,
        type: ctx.type,
        start_level: ctx.startLevel,
        moves: submission.moves,
        combo_reset_at: comboResetAt,
      },
      ctx.rules,
    );
  let result: ReplayResult;
  try {
    result = replay(null);
  } catch (error) {
    if (error instanceof InvalidMoveError) return { reason: 'invalid_moves' };
    throw error;
  }
  const lives = judgeLives(
    result.items.map((item) => item.correct),
    ctx.lives,
  );
  if (lives.problem) return { reason: lives.problem };
  // Correctness and levels don't depend on the combo, so only the points change.
  if (lives.resumeAt !== null) result = replay(lives.resumeAt);
  const problem = timingProblem(submission.moves, ctx, result);
  if (problem) return { reason: problem };
  const ranked =
    lives.resumeAt === null ? result.items : result.items.slice(0, lives.gameOverMove! + 1);
  return {
    result,
    gameOverMove: lives.gameOverMove,
    resumeAt: lives.resumeAt,
    rankedScore: ranked.reduce((sum, item) => sum + item.points, 0),
    rankedCorrect: ranked.filter((item) => item.correct).length,
    rankedAccuracyBp:
      ranked.length === 0
        ? 0
        : Math.floor((ranked.filter((item) => item.correct).length * 10000) / ranked.length),
    rankedBestCombo: longestRun(ranked),
  };
}

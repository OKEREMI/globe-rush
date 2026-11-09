import { InvalidMoveError, type Move } from './generators/v1/index.js';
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
}

export interface Submission {
  seed: string;
  moves: Move[];
  boosts_used?: string[];
  device_started_ms?: number;
  device_ended_ms?: number;
  monotonic_ms?: number;
}

export type Verdict = { reason: string } | { result: ReplayResult };

function timingProblem(moves: Move[], ctx: VerifyContext, replay: ReplayResult): string | null {
  const { wrong_lockout_ms, quick_ms } = ctx.rules.round;
  for (const [index, move] of moves.entries()) {
    if (move.answered_ms - move.shown_ms < ctx.minReactionMs) return 'reaction_time';
    if (index > 0) {
      const earliest =
        moves[index - 1]!.answered_ms + (replay.items[index - 1]!.correct ? 0 : wrong_lockout_ms);
      if (move.shown_ms < earliest) return 'timing_order';
    }
  }
  const last = moves[moves.length - 1];
  if (last && last.answered_ms > quick_ms + ctx.toleranceMs) return 'round_length';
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
  // Boosts arrive in M4; until then nothing can legitimately claim one.
  if ((submission.boosts_used ?? []).length > 0) return { reason: 'boost_not_available' };
  if (submission.moves.length > ctx.rules.round.max_items) return { reason: 'too_many_items' };
  if (ctx.offline) {
    const problem = offlineClockProblem(submission, ctx);
    if (problem) return { reason: problem };
  }
  let result: ReplayResult;
  try {
    result = replayRound(
      { seed: ctx.seed, type: ctx.type, start_level: ctx.startLevel, moves: submission.moves },
      ctx.rules,
    );
  } catch (error) {
    if (error instanceof InvalidMoveError) return { reason: 'invalid_moves' };
    throw error;
  }
  const problem = timingProblem(submission.moves, ctx, result);
  return problem ? { reason: problem } : { result };
}

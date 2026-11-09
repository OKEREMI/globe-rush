import { generate, isCorrect, type Item, type Move } from './generators/v1/index.js';
import { itemRng } from './generators/v1/rng.js';
import { PUZZLE_TYPES, type PuzzleRules, type PuzzleType } from './rules.types.js';
import { targetMsFor } from './scoring.js';

export interface DailySlot {
  type: PuzzleType;
  level: number;
}

export type GridMark = 'fast' | 'slow' | 'wrong';

export interface DailyReplay {
  correct: number;
  wrong: number;
  time_ms: number;
  grid: GridMark[];
  items: boolean[];
}

/** An index no Quick Round reaches, so the order is independent of the items. */
const PLAN_STREAM = 1000000;

function dailyRules(rules: PuzzleRules): NonNullable<PuzzleRules['daily']> {
  if (!rules.daily) throw new Error('These rules have no Daily Puzzle section');
  return rules.daily;
}

/** The same order for every player: 5 of each type, levels ramping 3 to 8. */
export function dailyPlan(seed: string, rules: PuzzleRules): DailySlot[] {
  const { items, per_type, level_min, level_max } = dailyRules(rules);
  const types = itemRng(seed, PLAN_STREAM).shuffled(
    PUZZLE_TYPES.flatMap((type) => Array.from({ length: per_type }, () => type)),
  );
  return types.map((type, index) => ({
    type,
    level: level_min + Math.floor((index * (level_max - level_min)) / (items - 1)),
  }));
}

export function dailyItem(seed: string, index: number, rules: PuzzleRules): Item {
  const slot = dailyPlan(seed, rules)[index]!;
  return generate(slot.type, seed, index, slot.level, rules);
}

export function replayDaily(seed: string, moves: Move[], rules: PuzzleRules): DailyReplay {
  const plan = dailyPlan(seed, rules);
  const result: DailyReplay = { correct: 0, wrong: 0, time_ms: 0, grid: [], items: [] };
  moves.forEach((move, index) => {
    const slot = plan[index]!;
    const right = isCorrect(generate(slot.type, seed, index, slot.level, rules), move);
    result.items.push(right);
    if (!right) {
      result.wrong += 1;
      result.grid.push('wrong');
      return;
    }
    result.correct += 1;
    const fast = move.answered_ms - move.shown_ms < targetMsFor(rules, slot.type, slot.level);
    result.grid.push(fast ? 'fast' : 'slow');
  });
  result.time_ms = moves[moves.length - 1]?.answered_ms ?? 0;
  return result;
}

export function rankTimeMs(timeMs: number, wrong: number, rules: PuzzleRules): number {
  return timeMs + wrong * dailyRules(rules).wrong_penalty_ms;
}

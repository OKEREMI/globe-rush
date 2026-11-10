import { generate, isCorrect, type Move } from './generators/v1/index.js';
import { bandFor, type PuzzleRules, type PuzzleType } from './rules.types.js';

const BP_SCALE = 10000;

/** Whole-number maths only, so Dart and TypeScript always agree. */
export function itemPoints(
  rules: PuzzleRules,
  level: number,
  timeMs: number,
  targetMs: number,
  combo: number,
): number {
  const { base, base_per_level, speed_bonus_bp, combo_step_bp, combo_max } = rules.scoring;
  const baseScore = base + base_per_level * level;
  const speed =
    BP_SCALE + Math.floor((speed_bonus_bp * Math.max(0, targetMs - timeMs)) / targetMs);
  const comboFactor = BP_SCALE + combo_step_bp * Math.min(combo, combo_max);
  return Math.floor((baseScore * speed * comboFactor) / (BP_SCALE * BP_SCALE));
}

export function targetMsFor(rules: PuzzleRules, type: PuzzleType, level: number): number {
  const bands: readonly { levels: [number, number]; target_ms: number }[] = rules[type];
  return bandFor(bands, level).target_ms;
}

export interface ReplayItem {
  level: number;
  correct: boolean;
  points: number;
}

export interface ReplayResult {
  score: number;
  correct: number;
  attempted: number;
  best_combo: number;
  accuracy_bp: number;
  /** The level the next item would use. */
  next_level: number;
  items: ReplayItem[];
}

export interface ReplayInput {
  seed: string;
  type: PuzzleType;
  start_level: number;
  moves: Move[];
  /** First move after a continue: the combo restarts there (decision G24). */
  combo_reset_at?: number | null;
}

/** Rebuilds a round from its seed and moves. The client's own score is ignored. */
export function replayRound(input: ReplayInput, rules: PuzzleRules): ReplayResult {
  const { min, max, up_after_correct, down_after_wrong, max_shift } = rules.levels;
  const floor = Math.max(min, input.start_level - max_shift);
  const ceiling = Math.min(max, input.start_level + max_shift);
  let level = input.start_level;
  let correctRun = 0;
  let wrongRun = 0;
  let combo = 0;
  const result: ReplayResult = {
    score: 0,
    correct: 0,
    attempted: 0,
    best_combo: 0,
    accuracy_bp: 0,
    next_level: level,
    items: [],
  };

  input.moves.forEach((move, index) => {
    if (index === input.combo_reset_at) combo = 0;
    const item = generate(input.type, input.seed, index, level, rules);
    const correct = isCorrect(item, move);
    let points = 0;
    result.attempted += 1;
    if (correct) {
      const timeMs = move.answered_ms - move.shown_ms;
      points = itemPoints(rules, level, timeMs, targetMsFor(rules, input.type, level), combo);
      result.score += points;
      result.correct += 1;
      combo += 1;
      result.best_combo = Math.max(result.best_combo, combo);
      correctRun += 1;
      wrongRun = 0;
    } else {
      combo = 0;
      correctRun = 0;
      wrongRun += 1;
    }
    result.items.push({ level, correct, points });
    if (correctRun >= up_after_correct) {
      level = Math.min(ceiling, level + 1);
      correctRun = 0;
    }
    if (wrongRun >= down_after_wrong) {
      level = Math.max(floor, level - 1);
      wrongRun = 0;
    }
  });
  result.next_level = level;
  result.accuracy_bp =
    result.attempted === 0 ? 0 : Math.floor((result.correct * BP_SCALE) / result.attempted);
  return result;
}

export function starsFor(rules: PuzzleRules, accuracyBp: number, isBest: boolean): number {
  if (accuracyBp >= rules.stars.three_accuracy_bp && isBest) return 3;
  return accuracyBp >= rules.stars.two_accuracy_bp ? 2 : 1;
}

export function levelForRating(rules: PuzzleRules, ratingX100: number): number {
  const { level_origin_x100, level_step_x100 } = rules.rating;
  const steps = Math.floor(
    (ratingX100 - level_origin_x100 + Math.floor(level_step_x100 / 2)) / level_step_x100,
  );
  return Math.min(rules.levels.max, Math.max(rules.levels.min, steps + 1));
}

/** accuracyBp is accuracy in hundredths of a percent. */
export function updatedRating(
  rules: PuzzleRules,
  ratingX100: number,
  roundsPlayed: number,
  accuracyBp: number,
): number {
  const { k_new, k_settled, new_rounds, target_bp, min_x100, max_x100 } = rules.rating;
  const k = roundsPlayed < new_rounds ? k_new : k_settled;
  const change = Math.trunc((k * (accuracyBp - target_bp)) / 100);
  return Math.min(max_x100, Math.max(min_x100, ratingX100 + change));
}

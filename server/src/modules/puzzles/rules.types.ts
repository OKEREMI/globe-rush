export type PuzzleType = 'what_comes_next' | 'number_balance' | 'rotate_fit';

export const PUZZLE_TYPES: readonly PuzzleType[] = [
  'what_comes_next',
  'number_balance',
  'rotate_fit',
];

interface LevelBand {
  levels: [number, number];
  target_ms: number;
}

export interface WhatComesNextBand extends LevelBand {
  tiles: number;
  options: number;
  rule_sets: string[][];
}

export interface NumberBalanceBand extends LevelBand {
  display: 'dots' | 'digits';
  forms: string[];
  max: number;
  tray: number;
}

export interface RotateFitBand extends LevelBand {
  grid: number;
  options: number;
  rotation: 'none' | 'quarter_half' | 'any' | 'player';
  pieces: number;
  piece_min: number;
  piece_max: number;
  distractors: string[];
}

export interface PuzzleRules {
  rules_version: number;
  generator: number;
  /** Absent only in v1, which predates the Daily Puzzle. */
  daily?: {
    items: number;
    per_type: number;
    level_min: number;
    level_max: number;
    wrong_penalty_ms: number;
  };
  round: { quick_ms: number; max_items: number; progress_set: number; wrong_lockout_ms: number };
  levels: {
    min: number;
    max: number;
    up_after_correct: number;
    down_after_wrong: number;
    max_shift: number;
  };
  scoring: {
    base: number;
    base_per_level: number;
    speed_bonus_bp: number;
    combo_step_bp: number;
    combo_max: number;
  };
  stars: { two_accuracy_bp: number; three_accuracy_bp: number };
  rating: {
    start_x100: number;
    min_x100: number;
    max_x100: number;
    level_origin_x100: number;
    level_step_x100: number;
    target_bp: number;
    k_new: number;
    k_settled: number;
    new_rounds: number;
  };
  what_comes_next: WhatComesNextBand[];
  number_balance: NumberBalanceBand[];
  rotate_fit: RotateFitBand[];
}

export function bandFor<T extends LevelBand>(bands: readonly T[], level: number): T {
  const band = bands.find((b) => level >= b.levels[0] && level <= b.levels[1]);
  if (!band) {
    throw new Error(`No rules for level ${level}`);
  }
  return band;
}

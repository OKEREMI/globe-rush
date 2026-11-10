import type { PuzzleRules, PuzzleType } from '../../rules.types.js';
import { balances, generateNumberBalance, type NumberBalanceItem } from './number-balance.js';
import { itemRng } from './rng.js';
import { generateRotateFit, piecesCorrect, type RotateFitItem } from './rotate-fit.js';
import { generateWhatComesNext, type WhatComesNextItem } from './what-comes-next.js';

export type Item = WhatComesNextItem | NumberBalanceItem | RotateFitItem;

export function generate(
  type: PuzzleType,
  seed: string,
  index: number,
  level: number,
  rules: PuzzleRules,
): Item {
  const rng = itemRng(seed, index);
  if (type === 'what_comes_next') return generateWhatComesNext(rng, level, rules);
  if (type === 'number_balance') return generateNumberBalance(rng, level, rules);
  return generateRotateFit(rng, level, rules);
}

export interface Move {
  shown_ms: number;
  answered_ms: number;
  choice?: number;
  placed?: number[];
  pieces?: { option: number; rotations: number }[];
  /** Quick Rounds only: a hint boost lit up the answer for this item. */
  hinted?: boolean;
}

export class InvalidMoveError extends Error {}

function inRange(value: number, length: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < length;
}

function assertDistinctIndexes(indexes: number[], length: number): void {
  if (new Set(indexes).size !== indexes.length || !indexes.every((i) => inRange(i, length))) {
    throw new InvalidMoveError('Tile or option index out of range');
  }
}

function checkPlaced(item: NumberBalanceItem, move: Move): boolean {
  const placed = move.placed;
  if (!placed || placed.length !== item.slots) throw new InvalidMoveError('Slots not all filled');
  assertDistinctIndexes(placed, item.tray.length);
  return balances(item, placed);
}

function checkPieces(item: RotateFitItem, move: Move): boolean {
  const pieces = move.pieces;
  if (!pieces || pieces.length === 0) throw new InvalidMoveError('No pieces placed');
  assertDistinctIndexes(pieces.map((p) => p.option), item.options.length);
  if (pieces.some((p) => !Number.isInteger(p.rotations) || p.rotations < 0)) {
    throw new InvalidMoveError('Invalid rotation count');
  }
  return piecesCorrect(item, pieces);
}

export function isCorrect(item: Item, move: Move): boolean {
  if (item.type === 'number_balance') return checkPlaced(item, move);
  if (item.type === 'rotate_fit') return checkPieces(item, move);
  if (move.choice === undefined || !inRange(move.choice, item.options.length)) {
    throw new InvalidMoveError('Invalid choice');
  }
  return move.choice === item.answer;
}

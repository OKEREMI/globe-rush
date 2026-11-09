import { bandFor, type NumberBalanceBand, type PuzzleRules } from '../../rules.types.js';
import type { Rng } from './rng.js';

export interface NumberBalanceItem {
  type: 'number_balance';
  level: number;
  display: 'dots' | 'digits';
  /** Operands of the left side; null marks a slot to fill. */
  left: (number | null)[];
  ops: string[];
  right: number;
  tray: number[];
  slots: number;
  /** One solution as tray indexes, in slot order. */
  answer: number[];
}

interface Equation {
  values: number[];
  slotPositions: number[];
  ops: string[];
  right: number;
}

const MAX_ATTEMPTS = 200;

/** Applies × before + and −. */
export function evaluate(values: number[], ops: string[]): number {
  const terms: number[] = [values[0]!];
  const signs: string[] = [];
  ops.forEach((op, index) => {
    const next = values[index + 1]!;
    if (op === '*') {
      terms[terms.length - 1] = terms[terms.length - 1]! * next;
    } else {
      signs.push(op);
      terms.push(next);
    }
  });
  return terms.slice(1).reduce((sum, term, index) => {
    return signs[index] === '-' ? sum - term : sum + term;
  }, terms[0]!);
}

function buildEquation(form: string, max: number, rng: Rng): Equation {
  if (form === 'a+_') {
    const total = rng.between(2, max);
    const a = rng.between(1, total - 1);
    return { values: [a, total - a], slotPositions: [1], ops: ['+'], right: total };
  }
  if (form === '_+_') {
    const total = rng.between(3, max);
    const x = rng.between(1, total - 1);
    return { values: [x, total - x], slotPositions: [0, 1], ops: ['+'], right: total };
  }
  if (form === '_-_') {
    const x = rng.between(2, max);
    const y = rng.between(1, x - 1);
    return { values: [x, y], slotPositions: [0, 1], ops: ['-'], right: x - y };
  }
  const m = rng.between(2, 5);
  const x = rng.between(1, Math.floor((max - 1) / m));
  const y = rng.between(1, max - m * x);
  const slotPositions = form === '_*m+_' ? [0, 2] : [0, 1, 2];
  return { values: [x, m, y], slotPositions, ops: ['*', '+'], right: m * x + y };
}

function buildTray(correct: number[], size: number, max: number, rng: Rng): number[] | null {
  if (new Set(correct).size !== correct.length) return null;
  const tray = correct.slice();
  let guard = 0;
  while (tray.length < size) {
    guard += 1;
    if (guard > 100) return null;
    const offset = rng.between(1, 3) * rng.pick([1, -1]);
    const value = rng.pick(correct) + offset;
    if (value >= 1 && value <= max && !tray.includes(value)) tray.push(value);
  }
  return rng.shuffled(tray);
}

function placements(trayLength: number, slots: number): number[][] {
  if (slots === 0) return [[]];
  const results: number[][] = [];
  for (const rest of placements(trayLength, slots - 1)) {
    for (let index = 0; index < trayLength; index += 1) {
      if (!rest.includes(index)) results.push([...rest, index]);
    }
  }
  return results;
}

function fill(equation: Equation, tray: number[], placement: number[]): number[] {
  const values = equation.values.slice();
  equation.slotPositions.forEach((position, slot) => {
    values[position] = tray[placement[slot]!]!;
  });
  return values;
}

/** Every arrangement that balances must use the same set of tiles. */
function balancingSets(equation: Equation, tray: number[]): Set<string> {
  const sets = new Set<string>();
  for (const placement of placements(tray.length, equation.slotPositions.length)) {
    if (evaluate(fill(equation, tray, placement), equation.ops) === equation.right) {
      sets.add(placement.slice().sort((a, b) => a - b).join(','));
    }
  }
  return sets;
}

function attempt(band: NumberBalanceBand, level: number, rng: Rng): NumberBalanceItem | null {
  const equation = buildEquation(rng.pick(band.forms), band.max, rng);
  const correct = equation.slotPositions.map((position) => equation.values[position]!);
  const tray = buildTray(correct, band.tray, band.max, rng);
  if (!tray || balancingSets(equation, tray).size !== 1) return null;
  return {
    type: 'number_balance',
    level,
    display: band.display,
    left: equation.values.map((value, position) =>
      equation.slotPositions.includes(position) ? null : value,
    ),
    ops: equation.ops,
    right: equation.right,
    tray,
    slots: correct.length,
    answer: correct.map((value) => tray.indexOf(value)),
  };
}

export function generateNumberBalance(
  rng: Rng,
  level: number,
  rules: PuzzleRules,
): NumberBalanceItem {
  const band = bandFor(rules.number_balance, level);
  for (let tries = 0; tries < MAX_ATTEMPTS; tries += 1) {
    const item = attempt(band, level, rng);
    if (item) return item;
  }
  throw new Error(`Could not build a Number Balance item at level ${level}`);
}

export function balances(item: NumberBalanceItem, placed: number[]): boolean {
  let slot = 0;
  const values = item.left.map((value) => {
    if (value !== null) return value;
    const tile = item.tray[placed[slot]!]!;
    slot += 1;
    return tile;
  });
  return evaluate(values, item.ops) === item.right;
}

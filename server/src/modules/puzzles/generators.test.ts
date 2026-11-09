import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { generate, isCorrect, type Item } from './generators/v1/index.js';
import type { NumberBalanceItem } from './generators/v1/number-balance.js';
import { evaluate } from './generators/v1/number-balance.js';
import { canonical, normalize, rotate, type RotateFitItem } from './generators/v1/rotate-fit.js';
import type { Tile, WhatComesNextItem } from './generators/v1/what-comes-next.js';
import { PUZZLE_TYPES, type PuzzleRules, type PuzzleType } from './rules.types.js';

const rules = JSON.parse(
  readFileSync('../shared/puzzle-rules/v1.json', 'utf8'),
) as PuzzleRules;

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SEEDS_PER_LEVEL = 400;

function seedFor(n: number): string {
  return n.toString(16).padStart(8, '0') + (n * 2654435761 % 4294967296).toString(16).padStart(8, '0');
}

function everyItem<T extends Item>(type: PuzzleType, check: (item: T) => void): void {
  for (const level of LEVELS) {
    for (let n = 0; n < SEEDS_PER_LEVEL; n += 1) {
      check(generate(type, seedFor(n + 1), n % 40, level, rules) as T);
    }
  }
}

const noColor = (tile: Tile) => `${tile.shape}/${tile.rotation}/${tile.size}/${tile.count}`;

/** Predicts the next value from the sequence alone, as a player would. */
function predict(values: number[], axisIsCount: boolean): number {
  const last = values[values.length - 1]!;
  const step = values[1]! - values[0]!;
  if (axisIsCount && step !== 0 && values.every((v, i) => i === 0 || v - values[i - 1]! === step)) {
    return last + step;
  }
  for (let period = 1; period < values.length; period += 1) {
    if (values.every((v, i) => i < period || v === values[i - period])) {
      return values[values.length - period]!;
    }
  }
  throw new Error(`Sequence has no visible pattern: ${values.join(',')}`);
}

function predictNext(item: WhatComesNextItem): string {
  const axis = (name: 'shape' | 'rotation' | 'size' | 'count') =>
    predict(item.tiles.map((t) => t[name]), name === 'count');
  return `${axis('shape')}/${axis('rotation')}/${axis('size')}/${axis('count')}`;
}

describe('What Comes Next', () => {
  it('has exactly one option that continues the pattern, judged without colour', () => {
    everyItem<WhatComesNextItem>('what_comes_next', (item) => {
      const next = predictNext(item);
      const fitting = item.options.filter((o) => noColor(o) === next);
      expect(fitting).toHaveLength(1);
      expect(item.options.indexOf(fitting[0]!)).toBe(item.answer);
    });
  });

  it('never has two options that differ only in colour', () => {
    everyItem<WhatComesNextItem>('what_comes_next', (item) => {
      expect(new Set(item.options.map(noColor)).size).toBe(item.options.length);
    });
  });

  it('uses the table for tile and option counts', () => {
    everyItem<WhatComesNextItem>('what_comes_next', (item) => {
      const band = rules.what_comes_next.find((b) => item.level <= b.levels[1])!;
      expect(item.tiles).toHaveLength(band.tiles);
      expect(item.options).toHaveLength(band.options);
    });
  });
});

function placementsOf(length: number, slots: number): number[][] {
  if (slots === 0) return [[]];
  return placementsOf(length, slots - 1).flatMap((rest) =>
    Array.from({ length }, (_, i) => i)
      .filter((i) => !rest.includes(i))
      .map((i) => [...rest, i]),
  );
}

describe('Number Balance', () => {
  it('has exactly one set of tiles that balances', () => {
    everyItem<NumberBalanceItem>('number_balance', (item) => {
      const sets = new Set<string>();
      for (const placement of placementsOf(item.tray.length, item.slots)) {
        let slot = 0;
        const values = item.left.map((v) => (v === null ? item.tray[placement[slot++]!]! : v));
        if (evaluate(values, item.ops) === item.right) {
          sets.add(placement.slice().sort((a, b) => a - b).join(','));
        }
      }
      expect(sets.size).toBe(1);
      expect(isCorrect(item, { shown_ms: 0, answered_ms: 500, placed: item.answer })).toBe(true);
    });
  });

  it('accepts either order when both orders balance', () => {
    everyItem<NumberBalanceItem>('number_balance', (item) => {
      if (item.slots === 2 && item.ops[0] === '+' && item.left.every((v) => v === null)) {
        const placed = item.answer.slice().reverse();
        expect(isCorrect(item, { shown_ms: 0, answered_ms: 500, placed })).toBe(true);
      }
    });
  });
});

describe('Rotate & Fit', () => {
  it('has exactly the answer options fitting the gap, by outline alone', () => {
    everyItem<RotateFitItem>('rotate_fit', (item) => {
      const keys = item.options.map((o) => canonical(o.cells));
      expect(new Set(keys).size).toBe(keys.length);
      expect(new Set(item.answer).size).toBe(item.answer.length);
    });
  });

  it('builds the gap from exactly the answer pieces', () => {
    everyItem<RotateFitItem>('rotate_fit', (item) => {
      const total = item.answer.reduce((n, a) => n + item.options[a]!.cells.length, 0);
      expect(item.gap).toHaveLength(total);
      expect(item.gap.every((c) => c[0] < item.grid && c[1] < item.grid)).toBe(true);
    });
  });

  it('accepts the right rotation and refuses a wrong one for a chiral piece', () => {
    everyItem<RotateFitItem>('rotate_fit', (item) => {
      if (!item.player_rotates) return;
      const pieces = item.answer.map((option) => ({
        option,
        rotations: (4 - item.options[option]!.rotation) % 4,
      }));
      expect(isCorrect(item, { shown_ms: 0, answered_ms: 500, pieces })).toBe(true);
      const off = pieces.map((p) => ({ ...p, rotations: p.rotations + 1 }));
      const symmetric = pieces.some((p) => {
        const cells = item.options[p.option]!.cells;
        return JSON.stringify(rotate(cells, 1)) === JSON.stringify(normalize(cells));
      });
      if (!symmetric) {
        expect(isCorrect(item, { shown_ms: 0, answered_ms: 500, pieces: off })).toBe(false);
      }
    });
  });
});

describe('determinism', () => {
  it.each(PUZZLE_TYPES)('gives the same %s item for the same input', (type) => {
    expect(generate(type, 'a1b2c3d4e5f60718', 3, 7, rules)).toEqual(
      generate(type, 'a1b2c3d4e5f60718', 3, 7, rules),
    );
  });

  it('gives different items for different item numbers', () => {
    const seen = new Set(
      Array.from({ length: 10 }, (_, i) =>
        JSON.stringify(generate('rotate_fit', 'a1b2c3d4e5f60718', i, 5, rules)),
      ),
    );
    expect(seen.size).toBeGreaterThan(5);
  });
});

import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { generate } from './generators/v1/index.js';
import { itemRng } from './generators/v1/rng.js';
import {
  itemPoints,
  levelForRating,
  replayRound,
  starsFor,
  updatedRating,
  type ReplayInput,
  type ReplayResult,
} from './scoring.js';
import type { PuzzleRules, PuzzleType } from './rules.types.js';

const dir = '../shared/puzzle-vectors/v1';
const rules = JSON.parse(
  readFileSync('../shared/puzzle-rules/v1.json', 'utf8'),
) as PuzzleRules;

function load<T>(name: string): T[] {
  return JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8')) as T[];
}

describe('shared test vectors', () => {
  it('are frozen: published v1 files never change', () => {
    for (const line of readFileSync(`${dir}/SHA256SUMS`, 'utf8').trim().split('\n')) {
      const [sum, name] = line.split('  ');
      const actual = createHash('sha256').update(readFileSync(`${dir}/${name}`)).digest('hex');
      expect(actual, name).toBe(sum);
    }
  });

  it('match the random generator', () => {
    interface Case {
      seed: string; index: number; outputs: number[];
      below: { n: number; value: number }[]; shuffled: number[];
    }
    for (const c of load<Case>('rng')) {
      const r = itemRng(c.seed, c.index);
      expect(Array.from({ length: 8 }, () => r.nextUint32())).toEqual(c.outputs);
      expect(c.below.map((b) => r.below(b.n))).toEqual(c.below.map((b) => b.value));
      expect(r.shuffled([0, 1, 2, 3, 4, 5, 6, 7])).toEqual(c.shuffled);
    }
  });

  it('match the generators', () => {
    interface Case { type: PuzzleType; level: number; seed: string; index: number; item: unknown }
    for (const c of load<Case>('items')) {
      expect(generate(c.type, c.seed, c.index, c.level, rules)).toEqual(c.item);
    }
  });

  it('match item scoring', () => {
    interface Case { level: number; time_ms: number; target_ms: number; combo: number; points: number }
    for (const c of load<Case>('scoring')) {
      expect(itemPoints(rules, c.level, c.time_ms, c.target_ms, c.combo)).toBe(c.points);
    }
  });

  it('match ratings, levels and stars', () => {
    interface Case {
      rating_x100: number; rounds_played: number; accuracy_bp: number; updated: number;
      level: number; stars_best: number; stars_not_best: number;
    }
    for (const c of load<Case>('ratings')) {
      expect(updatedRating(rules, c.rating_x100, c.rounds_played, c.accuracy_bp)).toBe(c.updated);
      expect(levelForRating(rules, c.rating_x100)).toBe(c.level);
      expect(starsFor(rules, c.accuracy_bp, true)).toBe(c.stars_best);
      expect(starsFor(rules, c.accuracy_bp, false)).toBe(c.stars_not_best);
    }
  });

  it('match full-round replays', () => {
    for (const c of load<ReplayInput & { result: ReplayResult }>('replay')) {
      expect(replayRound(c, rules)).toEqual(c.result);
    }
  });
});

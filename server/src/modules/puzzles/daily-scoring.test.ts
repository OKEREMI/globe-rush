import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dailyItem, dailyPlan, rankTimeMs, replayDaily, type DailyReplay, type DailySlot } from './daily-scoring.js';
import type { Move } from './generators/v1/index.js';
import type { PuzzleRules } from './rules.types.js';

const dir = '../shared/puzzle-vectors/daily-v1';
const rules = JSON.parse(readFileSync('../shared/puzzle-rules/v2.json', 'utf8')) as PuzzleRules;
const load = <T>(name: string) => JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8')) as T[];

describe('Daily Puzzle plan', () => {
  const plan = dailyPlan('a1b2c3d4e5f60718', rules);

  it('has 15 items, 5 of each type', () => {
    expect(plan).toHaveLength(15);
    for (const type of ['what_comes_next', 'number_balance', 'rotate_fit']) {
      expect(plan.filter((slot) => slot.type === type)).toHaveLength(5);
    }
  });

  it('ramps from level 3 to level 8', () => {
    expect(plan[0]!.level).toBe(3);
    expect(plan[14]!.level).toBe(8);
    plan.forEach((slot, i) => {
      if (i > 0) expect(slot.level).toBeGreaterThanOrEqual(plan[i - 1]!.level);
    });
  });

  it('is identical for everyone with the same seed', () => {
    expect(dailyItem('a1b2c3d4e5f60718', 7, rules)).toEqual(dailyItem('a1b2c3d4e5f60718', 7, rules));
  });
});

describe('daily test vectors', () => {
  it('are frozen', () => {
    for (const line of readFileSync(`${dir}/SHA256SUMS`, 'utf8').trim().split('\n')) {
      const [sum, name] = line.split('  ');
      expect(createHash('sha256').update(readFileSync(`${dir}/${name}`)).digest('hex'), name).toBe(sum);
    }
  });

  it('match plans and items', () => {
    for (const c of load<{ seed: string; plan: DailySlot[]; items: unknown[] }>('plans')) {
      expect(dailyPlan(c.seed, rules)).toEqual(c.plan);
      c.items.forEach((item, i) => expect(dailyItem(c.seed, i, rules)).toEqual(item));
    }
  });

  it('match replays and rank time', () => {
    for (const c of load<{ seed: string; moves: Move[]; replay: DailyReplay; rank_time_ms: number }>('replays')) {
      const replay = replayDaily(c.seed, c.moves, rules);
      expect(replay).toEqual(c.replay);
      expect(rankTimeMs(replay.time_ms, replay.wrong, rules)).toBe(c.rank_time_ms);
    }
  });
});

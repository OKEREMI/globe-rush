/**
 * Writes the Daily Puzzle test cases. Frozen once committed, like generator
 * vectors: SHA256SUMS makes any later change fail the tests.
 *
 *   npx tsx scripts/generate-daily-vectors.ts
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dailyItem, dailyPlan, rankTimeMs, replayDaily } from '../src/modules/puzzles/daily-scoring.js';
import type { Item, Move } from '../src/modules/puzzles/generators/v1/index.js';
import type { PuzzleRules } from '../src/modules/puzzles/rules.types.js';

const dir = '../shared/puzzle-vectors/daily-v1';
if (existsSync(`${dir}/SHA256SUMS`)) throw new Error('daily-v1 vectors are frozen.');
const rules = JSON.parse(readFileSync('../shared/puzzle-rules/v2.json', 'utf8')) as PuzzleRules;
const seeds = ['0000000000000000', 'ffffffffffffffff', '0123456789abcdef', 'a1b2c3d4e5f60718', 'deadbeefcafef00d'];

function answer(item: Item, wrong: boolean): Partial<Move> {
  if (item.type === 'what_comes_next') {
    return { choice: wrong ? (item.answer + 1) % item.options.length : item.answer };
  }
  if (item.type === 'number_balance') {
    if (!wrong) return { placed: item.answer };
    const unused = item.tray.findIndex((_, i) => !item.answer.includes(i));
    return { placed: [unused, ...item.answer.slice(1)] };
  }
  const pieces = item.answer.map((option) => ({
    option,
    rotations: item.player_rotates ? (4 - item.options[option]!.rotation) % 4 : 0,
  }));
  if (!wrong) return { pieces };
  const other = item.options.findIndex((_, i) => !item.answer.includes(i));
  return { pieces: [{ option: other, rotations: 0 }, ...pieces.slice(1)] };
}

const plans = seeds.map((seed) => ({
  seed,
  plan: dailyPlan(seed, rules),
  items: Array.from({ length: 15 }, (_, i) => dailyItem(seed, i, rules)),
}));

const replays = seeds.map((seed, n) => {
  const moves: Move[] = [];
  let clock = 0;
  for (let index = 0; index < 15; index += 1) {
    const wrong = n > 0 && index % (n + 2) === n + 1;
    const shown_ms = clock;
    const answered_ms = shown_ms + 500 + ((index * 941) % 7000);
    moves.push({ shown_ms, answered_ms, ...answer(dailyItem(seed, index, rules), wrong) });
    clock = answered_ms + (wrong ? rules.round.wrong_lockout_ms : 0);
  }
  const replay = replayDaily(seed, moves, rules);
  return { seed, moves, replay, rank_time_ms: rankTimeMs(replay.time_ms, replay.wrong, rules) };
});

const files: Record<string, unknown> = { plans, replays };
const sums = Object.entries(files).map(([name, data]) => {
  const text = `${JSON.stringify(data)}\n`;
  writeFileSync(`${dir}/${name}.json`, text);
  return `${createHash('sha256').update(text).digest('hex')}  ${name}.json`;
});
writeFileSync(`${dir}/SHA256SUMS`, `${sums.join('\n')}\n`);
console.log(sums.join('\n'));

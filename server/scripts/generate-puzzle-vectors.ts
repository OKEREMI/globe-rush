/**
 * Writes the shared test cases that Dart and TypeScript must both pass.
 * Run once per generator version. Once committed, a version's files are frozen:
 * SHA256SUMS makes any later change fail the tests.
 *
 *   npx tsx scripts/generate-puzzle-vectors.ts
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generate, type Item, type Move } from '../src/modules/puzzles/generators/v1/index.js';
import { itemRng } from '../src/modules/puzzles/generators/v1/rng.js';
import {
  itemPoints,
  levelForRating,
  replayRound,
  starsFor,
  updatedRating,
} from '../src/modules/puzzles/scoring.js';
import { PUZZLE_TYPES, type PuzzleRules, type PuzzleType } from '../src/modules/puzzles/rules.types.js';

const dir = '../shared/puzzle-vectors/v1';
if (existsSync(`${dir}/SHA256SUMS`)) {
  throw new Error('v1 vectors are frozen. Add a new generator version instead.');
}
const rules = JSON.parse(readFileSync('../shared/puzzle-rules/v1.json', 'utf8')) as PuzzleRules;

const seeds = [
  '0000000000000000', 'ffffffffffffffff', '0123456789abcdef', 'a1b2c3d4e5f60718',
  'deadbeefcafef00d', '00000001ffffffff', '7fffffff80000000', '5a5a5a5aa5a5a5a5',
  '1111111122222222', '9e3779b97f4a7c15',
];

const rng = seeds.flatMap((seed) =>
  [0, 1, 79].map((index) => {
    const r = itemRng(seed, index);
    return {
      seed,
      index,
      outputs: Array.from({ length: 8 }, () => r.nextUint32()),
      below: [2, 3, 7, 100, 1000].map((n) => ({ n, value: r.below(n) })),
      shuffled: r.shuffled([0, 1, 2, 3, 4, 5, 6, 7]),
    };
  }),
);

const items = PUZZLE_TYPES.flatMap((type) =>
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((level) =>
    seeds.map((seed, n) => ({
      type, level, seed, index: n * 3,
      item: generate(type, seed, n * 3, level, rules),
    })),
  ),
);

const scoring = [1, 5, 10].flatMap((level) =>
  [0, 1, 150, 1499, 3000, 9999].flatMap((time_ms) =>
    [3000, 7000].flatMap((target_ms) =>
      [0, 1, 5, 9].map((combo) => ({
        level, time_ms, target_ms, combo,
        points: itemPoints(rules, level, time_ms, target_ms, combo),
      })),
    ),
  ),
);

const ratings = [75000, 80000, 84999, 85000, 90000, 123456, 175000].flatMap((rating_x100) =>
  [0, 9, 10, 50].flatMap((rounds_played) =>
    [0, 3333, 6500, 6501, 10000].map((accuracy_bp) => ({
      rating_x100, rounds_played, accuracy_bp,
      updated: updatedRating(rules, rating_x100, rounds_played, accuracy_bp),
      level: levelForRating(rules, rating_x100),
      stars_best: starsFor(rules, accuracy_bp, true),
      stars_not_best: starsFor(rules, accuracy_bp, false),
    })),
  ),
);

function answerMove(item: Item, wrong: boolean): Partial<Move> {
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

function playRound(seed: string, type: PuzzleType, startLevel: number, wrongEvery: number) {
  const moves: Move[] = [];
  let clock = 0;
  for (let index = 0; index < 24; index += 1) {
    const level = replayRound({ seed, type, start_level: startLevel, moves }, rules).next_level;
    const item = generate(type, seed, index, level, rules);
    const wrong = wrongEvery > 0 && index % wrongEvery === wrongEvery - 1;
    const shown_ms = clock + (wrong ? rules.round.wrong_lockout_ms : 0);
    const answered_ms = shown_ms + 400 + ((index * 337) % 2600);
    moves.push({ shown_ms, answered_ms, ...answerMove(item, wrong) });
    clock = answered_ms;
  }
  const input = { seed, type, start_level: startLevel, moves };
  return { ...input, result: replayRound(input, rules) };
}

const replay = PUZZLE_TYPES.flatMap((type) =>
  [[1, 0], [2, 4], [5, 3], [9, 2], [10, 7]].map(([start, wrongEvery], n) =>
    playRound(seeds[n + 2]!, type, start!, wrongEvery!),
  ),
);

const files: Record<string, unknown> = { rng, items, scoring, ratings, replay };
const sums = Object.entries(files).map(([name, data]) => {
  const text = `${JSON.stringify(data)}\n`;
  writeFileSync(`${dir}/${name}.json`, text);
  return `${createHash('sha256').update(text).digest('hex')}  ${name}.json`;
});
writeFileSync(`${dir}/SHA256SUMS`, `${sums.join('\n')}\n`);
console.log(sums.join('\n'));

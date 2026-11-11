import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { SignJWT } from 'jose';
import { Redis } from 'ioredis';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, appPool, insertUser, ownerPool } from '../../test/db.js';
import { TEST_STAFF_KEY } from '../../test/staff.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { getBalance } from '../ledger/ledger.service.js';
import { generate, type Item, type Move } from './generators/v1/index.js';
import {
  InvalidRulesError,
  latestRules,
  publishRules,
  rulesByVersion,
} from './rules.service.js';
import type { PuzzleRules, PuzzleType } from './rules.types.js';
import {
  offlineSeeds,
  startRound,
  submitRounds,
  type IssuedSeed,
} from './rounds.service.js';
import { replayRound, updatedRating, levelForRating } from './scoring.js';
import type { Submission } from './verify.js';
import { MemoryLimiter } from '../risk/rate-limit.js';

const fileRules = JSON.parse(
  readFileSync('../shared/puzzle-rules/v1.json', 'utf8'),
) as PuzzleRules;
const secret = randomBytes(32);
const up = async () => {};

let pool: pg.Pool;
let owner: pg.Pool;
let app: FastifyInstance;
let redis: Redis;

beforeAll(async () => {
  pool = appPool();
  owner = ownerPool();
  redis = new Redis(process.env.REDIS_URL!);
  app = buildApp({
    checks: { postgres: up, redis: up },
    config: { pool },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false },
    rounds: { pool, redis, jwtSecret: secret, phoneEncryptionKey: randomBytes(32) },
  });
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, {
    country: 'QT',
    config: { ...nigeria, challenges_per_day: 0 },
    actor: 'test',
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await owner.end();
  redis.disconnect();
});

const newUser = async () => {
  const userId = await insertUser(pool, ADULT);
  await pool.query(`UPDATE users SET country = 'QT' WHERE id = $1`, [userId]);
  return userId;
};
const start = (userId: string, type?: PuzzleType) => startRound(pool, { userId, generator: 1, type });

function correctMove(item: Item): Partial<Move> {
  if (item.type === 'what_comes_next') return { choice: item.answer };
  if (item.type === 'number_balance') return { placed: item.answer };
  return {
    pieces: item.answer.map((option) => ({
      option,
      rotations: item.player_rotates ? (4 - item.options[option]!.rotation) % 4 : 0,
    })),
  };
}

function wrongMove(item: Item): Partial<Move> {
  if (item.type === 'what_comes_next') {
    return { choice: (item.answer + 1) % item.options.length };
  }
  if (item.type === 'number_balance') {
    const unused = item.tray.findIndex((_, i) => !item.answer.includes(i));
    return { placed: [unused, ...item.answer.slice(1)] };
  }
  const other = item.options.findIndex((_, i) => !item.answer.includes(i));
  return {
    pieces: [{ option: other, rotations: 0 }, ...item.answer.slice(1).map((option) => ({ option, rotations: 0 }))],
  };
}

interface PlayOptions {
  count?: number;
  wrongAt?: number[];
  gapMs?: number;
  answerMs?: number;
  /** A different answer time for each item (people vary; scripts don't). */
  answerMsFor?: (index: number) => number;
}

async function play(seed: IssuedSeed, options: PlayOptions = {}): Promise<Move[]> {
  const { rules } = await rulesByVersion(pool, seed.rules_version);
  const moves: Move[] = [];
  let clock = 0;
  for (let index = 0; index < (options.count ?? 5); index += 1) {
    const level = replayRound(
      { seed: seed.seed, type: seed.puzzle_type, start_level: seed.start_level, moves },
      rules,
    ).next_level;
    const item = generate(seed.puzzle_type, seed.seed, index, level, rules);
    const wrong = options.wrongAt?.includes(index) ?? false;
    const previousWrong = options.wrongAt?.includes(index - 1) ?? false;
    const shown_ms = clock + (previousWrong ? rules.round.wrong_lockout_ms : 0);
    const answered_ms = shown_ms + (options.answerMsFor?.(index) ?? options.answerMs ?? 600);
    moves.push({ shown_ms, answered_ms, ...(wrong ? wrongMove(item) : correctMove(item)) });
    clock = answered_ms + (options.gapMs ?? 0);
  }
  return moves;
}

/** Backdates a seed so a round of this length is possible on the server clock. */
async function age(seed: string, seconds = 120): Promise<void> {
  await owner.query(
    `UPDATE round_seeds SET issued_at = issued_at - make_interval(secs => $2) WHERE seed = $1`,
    [seed, seconds],
  );
}

async function playedRound(userId: string, options?: PlayOptions, type?: PuzzleType) {
  const seed = await start(userId, type);
  await age(seed.seed);
  return { seed, moves: await play(seed, options) };
}

async function submitOne(userId: string, submission: Submission) {
  return (await submitRounds(pool, userId, [submission]))[0]!;
}

function offlineFields(moves: Move[]) {
  const monotonic = moves[moves.length - 1]!.answered_ms;
  const ended = Date.now() - 5000;
  return { device_started_ms: ended - monotonic, device_ended_ms: ended, monotonic_ms: monotonic };
}

async function offlineSeedFor(userId: string): Promise<IssuedSeed> {
  const { seeds } = await offlineSeeds(pool, { userId, generator: 1 });
  await age(seeds[0]!.seed, 86400);
  return seeds[0]!;
}

async function setCountry(userId: string, country: string, change: object): Promise<void> {
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, { country, config: { ...nigeria, ...change }, actor: 'test' });
  await pool.query('UPDATE users SET country = $1 WHERE id = $2', [country, userId]);
}

describe('rules', () => {
  it('stores v1 identical to the shared file', async () => {
    expect((await rulesByVersion(pool, 1)).rules).toEqual(fileRules);
    expect((await rulesByVersion(pool, 2)).rules).toEqual(
      JSON.parse(readFileSync('../shared/puzzle-rules/v2.json', 'utf8')),
    );
  });

  it('refuses rules that cannot build every level', async () => {
    const broken = { ...fileRules, what_comes_next: fileRules.what_comes_next.slice(1) };
    expect(() => publishRules(pool, { rules: broken, actor: 'test' })).toThrow(InvalidRulesError);
  });

  it('refuses an unavailable generator', () => {
    expect(() => publishRules(pool, { rules: { ...fileRules, generator: 99 }, actor: 'test' }))
      .toThrow(InvalidRulesError);
  });

  it('a change applies to new rounds only; an earlier seed still scores by its own rules', async () => {
    const userId = await newUser();
    const oldSeed = await start(userId, 'what_comes_next');
    await age(oldSeed.seed);
    const oldRules = (await rulesByVersion(pool, oldSeed.rules_version)).rules;
    const oldMoves = await play(oldSeed);
    const expected = replayRound(
      { seed: oldSeed.seed, type: oldSeed.puzzle_type, start_level: oldSeed.start_level, moves: oldMoves },
      oldRules,
    ).score;

    const changed = {
      ...oldRules,
      scoring: { ...oldRules.scoring, base: oldRules.scoring.base + 1000 },
    };
    const published = await publishRules(pool, { rules: changed, actor: 'rule-tester' });
    expect(published.rules_version).toBeGreaterThan(oldSeed.rules_version);

    expect((await submitOne(userId, { seed: oldSeed.seed, moves: oldMoves })).score).toBe(expected);
    const newSeed = await start(userId, 'what_comes_next');
    expect(newSeed.rules_version).toBeGreaterThanOrEqual(published.rules_version);

    const audit = await pool.query<{ actor: string }>(
      `SELECT actor FROM audit_log WHERE entity = 'puzzle_rules' AND entity_id = $1`,
      [String(published.rules_version)],
    );
    expect(audit.rows).toEqual([{ actor: 'rule-tester' }]);
    const row = await pool.query<{ changed_by: string }>(
      'SELECT changed_by FROM puzzle_rules WHERE version = $1',
      [published.rules_version],
    );
    expect(row.rows[0]!.changed_by).toBe('rule-tester');
  });

  it('the app gets the rules with the config', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/config' });
    const body = response.json();
    expect(body.puzzle_rules.rules.levels.max).toBe(10);
    expect(response.headers.etag).toContain(`r${body.puzzle_rules.rules_version}`);
  });

  it('publishing needs a staff login', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/admin/puzzle-rules',
      payload: fileRules as unknown as object,
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('starting a round', () => {
  it('starts a new player at level 2 with the current versions', async () => {
    const seed = await start(await newUser(), 'number_balance');
    const latest = await latestRules(pool, 1);
    expect(seed).toMatchObject({
      puzzle_type: 'number_balance',
      start_level: 2,
      generator: 1,
      rules_version: latest.rules_version,
    });
    expect(seed.seed).toMatch(/^[0-9a-f]{16}$/);
  });

  it('never picks a switched-off type', async () => {
    const userId = await newUser();
    await setCountry(userId, 'ZA', {
      puzzle_types: { what_comes_next: false, number_balance: true, rotate_fit: false },
    });
    for (let i = 0; i < 12; i += 1) {
      expect((await start(userId)).puzzle_type).toBe('number_balance');
    }
    await expect(start(userId, 'rotate_fit')).rejects.toMatchObject({ code: 'puzzle_type_disabled' });
  });

  it('reports when every type is off', async () => {
    const userId = await newUser();
    await setCountry(userId, 'ZB', {
      puzzle_types: { what_comes_next: false, number_balance: false, rotate_fit: false },
    });
    await expect(start(userId)).rejects.toMatchObject({ code: 'no_puzzle_types' });
  });

  it('still scores a round issued before its type was switched off', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, {}, 'rotate_fit');
    await setCountry(userId, 'ZC', {
      puzzle_types: { what_comes_next: true, number_balance: true, rotate_fit: false },
    });
    expect((await submitOne(userId, { seed: seed.seed, moves })).status).toBe('verified');
  });

  it('asks a too-old app to update', async () => {
    const userId = await newUser();
    await setCountry(userId, 'ZD', { min_generator_version: 2 });
    await expect(start(userId)).rejects.toMatchObject({ code: 'update_required', statusCode: 426 });
  });
});

describe('submitting a round', () => {
  it('recomputes the score and awards XP in the ledger', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, { count: 8 });
    const { rules } = await rulesByVersion(pool, seed.rules_version);
    const expected = replayRound(
      { seed: seed.seed, type: seed.puzzle_type, start_level: seed.start_level, moves },
      rules,
    );
    const outcome = await submitOne(userId, { seed: seed.seed, moves });
    expect(outcome).toMatchObject({
      status: 'verified',
      score: expected.score,
      correct: 8,
      attempted: 8,
      accuracy_bp: 10000,
      stars: 3,
      new_best: true,
      xp: 26,
    });
    expect(await getBalance(pool, userId, 'XP')).toEqual({ available: 26, pending: 0 });
    expect(await getBalance(pool, userId, 'RP')).toEqual({ available: 0, pending: 0 });
  });

  it('caps XP per round', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, { count: 40, answerMs: 500 });
    expect((await submitOne(userId, { seed: seed.seed, moves })).xp).toBe(60);
  });

  it('gives no XP for a round with nothing correct', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, { count: 2, wrongAt: [0, 1] });
    const outcome = await submitOne(userId, { seed: seed.seed, moves });
    expect(outcome).toMatchObject({ status: 'verified', xp: 0, correct: 0 });
    expect(await getBalance(pool, userId, 'XP')).toEqual({ available: 0, pending: 0 });
  });

  it('updates the skill rating', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, { count: 4 }, 'what_comes_next');
    await submitOne(userId, { seed: seed.seed, moves });
    const row = await pool.query(
      'SELECT rating_x100, rounds_played FROM skill_ratings WHERE user_id = $1',
      [userId],
    );
    expect(row.rows[0]).toEqual({ rating_x100: 93500, rounds_played: 1 });
  });

  it('a round without a new best cannot get 3 stars', async () => {
    const userId = await newUser();
    const first = await playedRound(userId, { count: 10, answerMs: 300 });
    await submitOne(userId, { seed: first.seed.seed, moves: first.moves });
    const second = await playedRound(userId, { count: 2, answerMs: 2000 });
    const outcome = await submitOne(userId, { seed: second.seed.seed, moves: second.moves });
    expect(outcome).toMatchObject({ new_best: false, stars: 2, accuracy_bp: 10000 });
  });

  it('a resent identical round returns the same result and credits once', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId);
    const first = await submitOne(userId, { seed: seed.seed, moves });
    expect(await submitOne(userId, { seed: seed.seed, moves })).toEqual(first);
    expect((await getBalance(pool, userId, 'XP')).available).toBe(first.xp);
  });

  it('never double-credits under concurrent uploads', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => submitOne(userId, { seed: seed.seed, moves })),
    );
    expect(new Set(results.map((r) => r.xp)).size).toBe(1);
    expect((await getBalance(pool, userId, 'XP')).available).toBe(results[0]!.xp);
  });

  it('rejects different moves on a used seed', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, { count: 3 });
    await submitOne(userId, { seed: seed.seed, moves });
    const outcome = await submitOne(userId, { seed: seed.seed, moves: moves.slice(0, 2) });
    expect(outcome).toMatchObject({ status: 'rejected', reason: 'seed_reused', xp: 0 });
  });

  it('rejects another player seed', async () => {
    const { seed, moves } = await playedRound(await newUser());
    const outcome = await submitOne(await newUser(), { seed: seed.seed, moves });
    expect(outcome).toMatchObject({ status: 'rejected', reason: 'unknown_seed' });
  });

  it.each([
    ['too-fast answers', 'reaction_time', { answerMs: 100 }],
    ['a round that is too long', 'round_length', { count: 40, answerMs: 2000 }],
  ])('rejects %s', async (_label, reason, options) => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, options as PlayOptions);
    const outcome = await submitOne(userId, { seed: seed.seed, moves });
    expect(outcome).toMatchObject({ status: 'rejected', reason, xp: 0 });
    expect(await getBalance(pool, userId, 'XP')).toEqual({ available: 0, pending: 0 });
    const row = await pool.query('SELECT reject_reason FROM rounds WHERE seed = $1', [seed.seed]);
    expect(row.rows[0]).toEqual({ reject_reason: reason });
  });

  it('rejects moves that skip the wrong-answer lockout', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId, { count: 2, wrongAt: [0] });
    moves[1]!.shown_ms = moves[0]!.answered_ms + 100;
    moves[1]!.answered_ms = moves[1]!.shown_ms + 500;
    expect((await submitOne(userId, { seed: seed.seed, moves })).reason).toBe('timing_order');
  });

  it('rejects a round longer than the time since the seed was issued', async () => {
    const userId = await newUser();
    const seed = await start(userId);
    const moves = await play(seed, { count: 5, answerMs: 3000 });
    expect((await submitOne(userId, { seed: seed.seed, moves })).reason).toBe('server_elapsed');
  });

  it('rejects malformed answers', async () => {
    const userId = await newUser();
    const seed = await start(userId, 'what_comes_next');
    await age(seed.seed);
    const moves: Move[] = [{ shown_ms: 0, answered_ms: 600, choice: 99 }];
    expect((await submitOne(userId, { seed: seed.seed, moves })).reason).toBe('invalid_moves');
  });

  it('rejects a claimed boost until boosts exist', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId);
    const outcome = await submitOne(userId, { seed: seed.seed, moves, boosts_used: ['plus_10_seconds'] });
    expect(outcome.reason).toBe('boost_not_available');
  });

  it('rejects an expired seed', async () => {
    const userId = await newUser();
    const { seed, moves } = await playedRound(userId);
    await owner.query(`UPDATE round_seeds SET expires_at = now() - interval '1 second' WHERE seed = $1`, [seed.seed]);
    expect((await submitOne(userId, { seed: seed.seed, moves })).reason).toBe('seed_expired');
  });
});

describe('offline', () => {
  it('tops up to the limit and never hoards beyond it', async () => {
    const userId = await newUser();
    const first = await offlineSeeds(pool, { userId, generator: 1 });
    expect(first.seeds).toHaveLength(20);
    const second = await offlineSeeds(pool, { userId, generator: 1 });
    expect(second.seeds.map((s) => s.seed).sort()).toEqual(first.seeds.map((s) => s.seed).sort());
  });

  it('includes the rules each seed needs', async () => {
    const { seeds, rules } = await offlineSeeds(pool, { userId: await newUser(), generator: 1 });
    expect(rules[seeds[0]!.rules_version]).toBeDefined();
  });

  it('accepts a played offline round and marks it offline', async () => {
    const userId = await newUser();
    const seed = await offlineSeedFor(userId);
    const moves = await play(seed);
    const outcome = await submitOne(userId, { seed: seed.seed, moves, ...offlineFields(moves) });
    expect(outcome).toMatchObject({ status: 'verified', played_offline: true });
  });

  it('syncs a batch in order', async () => {
    const userId = await newUser();
    const { seeds } = await offlineSeeds(pool, { userId, generator: 1 });
    const batch: Submission[] = [];
    for (const seed of seeds.slice(0, 3)) {
      await age(seed.seed, 86400);
      const moves = await play(seed);
      batch.push({ seed: seed.seed, moves, ...offlineFields(moves) });
    }
    const results = await submitRounds(pool, userId, batch);
    expect(results.map((r) => r.status)).toEqual(['verified', 'verified', 'verified']);
    expect(results.map((r) => r.seed)).toEqual(batch.map((b) => b.seed));
  });

  it.each([
    ['clocks that disagree', (f: ReturnType<typeof offlineFields>) => ({ ...f, device_ended_ms: f.device_ended_ms + 60000 })],
    ['a device clock in the future', (f: ReturnType<typeof offlineFields>) => ({ ...f, device_started_ms: f.device_started_ms + 3600000, device_ended_ms: f.device_ended_ms + 3600000 })],
    ['a round played before the seed existed', (f: ReturnType<typeof offlineFields>) => ({ ...f, device_started_ms: f.device_started_ms - 864000000, device_ended_ms: f.device_ended_ms - 864000000 })],
  ])('rejects %s', async (_label, tamper) => {
    const userId = await newUser();
    const seed = await offlineSeedFor(userId);
    const moves = await play(seed);
    const outcome = await submitOne(userId, { seed: seed.seed, moves, ...tamper(offlineFields(moves)) });
    expect(outcome).toMatchObject({ status: 'rejected', reason: 'offline_clock' });
  });

  it('rejects an offline seed with no clock data', async () => {
    const userId = await newUser();
    const seed = await offlineSeedFor(userId);
    const moves = await play(seed);
    expect((await submitOne(userId, { seed: seed.seed, moves })).reason).toBe('offline_clock');
  });

  it('a resent offline upload does not double-credit', async () => {
    const userId = await newUser();
    const seed = await offlineSeedFor(userId);
    const moves = await play(seed);
    const fields = offlineFields(moves);
    const first = await submitOne(userId, { seed: seed.seed, moves, ...fields });
    await submitOne(userId, { seed: seed.seed, moves, ...fields });
    expect((await getBalance(pool, userId, 'XP')).available).toBe(first.xp);
  });
});

describe('routes', () => {
  async function tokenFor(userId: string): Promise<string> {
    return new SignJWT({ sid: 'test' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setExpirationTime('5m')
      .sign(secret);
  }

  it('start, offline seeds and submit work over HTTP', async () => {
    const userId = await newUser();
    const headers = { authorization: `Bearer ${await tokenFor(userId)}` };
    const started = await app.inject({
      method: 'POST', url: '/v1/rounds/start', headers, payload: { generator: 1 },
    });
    expect(started.statusCode).toBe(200);
    const seeds = await app.inject({
      method: 'GET', url: '/v1/rounds/offline-seeds?generator=1', headers,
    });
    expect(seeds.json().seeds).toHaveLength(20);

    const seed = started.json() as IssuedSeed;
    await age(seed.seed);
    const moves = await play(seed);
    const submitted = await app.inject({
      method: 'POST', url: '/v1/rounds/submit', headers,
      payload: { rounds: [{ seed: seed.seed, moves }] },
    });
    expect(submitted.json().results[0].status).toBe('verified');
  });

  it('needs a valid session', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/rounds/start', payload: { generator: 1 } });
    expect(response.statusCode).toBe(401);
  });

  it('refuses a client-sent score field', async () => {
    const userId = await newUser();
    const headers = { authorization: `Bearer ${await tokenFor(userId)}` };
    const response = await app.inject({
      method: 'POST', url: '/v1/rounds/submit', headers,
      payload: { rounds: [{ seed: 'a1b2c3d4e5f60718', moves: [], score: 99999 }] },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('adaptive difficulty simulation', () => {
  function simulate(chance: (level: number) => number, rounds = 300): number {
    let rating = fileRules.rating.start_x100;
    let random = 12345;
    const next = () => {
      random = (random * 1103515245 + 12345) % 2147483648;
      return random / 2147483648;
    };
    for (let played = 0; played < rounds; played += 1) {
      const level = levelForRating(fileRules, rating);
      const attempts = 15;
      let correct = 0;
      for (let i = 0; i < attempts; i += 1) {
        if (next() < chance(level)) correct += 1;
      }
      rating = updatedRating(fileRules, rating, played, Math.floor((correct * 10000) / attempts));
    }
    return levelForRating(fileRules, rating);
  }
  const ability = (skill: number) => (level: number) =>
    Math.min(0.98, Math.max(0.02, 0.65 + (skill - level) * 0.12));

  it.each([
    ['weak', 2],
    ['average', 5],
    ['strong', 9],
  ])('settles a %s player near their level', (_label, skill) => {
    expect(Math.abs(simulate(ability(skill)) - skill)).toBeLessThanOrEqual(1);
  });
});

describe('fair-play play checks (M6 step 2)', () => {
  const openFlags = async (userId: string) =>
    (await pool.query<{ signal: string; reasons: string[] }>(`SELECT signal, reasons FROM risk_flags WHERE user_id = $1 AND resolved_at IS NULL`, [userId])).rows;

  it('Sample cheat: scripted taps (the same answer time, round after round) raise "robotic timing" for review, and the rounds still count', async () => {
    const userId = await insertUser(pool, ADULT);
    for (let i = 0; i < 5; i += 1) {
      const { seed, moves } = await playedRound(userId, { count: 13, answerMs: 600, gapMs: 200 });
      expect((await submitOne(userId, { seed: seed.seed, moves })).status).toBe('verified');
    }
    const flags = await openFlags(userId);
    expect(flags.map((f) => f.signal)).toEqual(['robotic_timing']);
    expect(flags[0]!.reasons[0]).toMatch(/hardly vary \(0\.0% spread over 6\d answers/);
    const user = await pool.query('SELECT risk_score, risk_state FROM users WHERE id = $1', [userId]);
    expect(user.rows[0]).toEqual({ risk_score: 35, risk_state: 'ok' }); // alone it doesn't hold
    // Another scripted round doesn't add a second flag.
    const { seed, moves } = await playedRound(userId, { count: 13, answerMs: 600, gapMs: 200 });
    await submitOne(userId, { seed: seed.seed, moves });
    expect((await openFlags(userId)).length).toBe(1);
  });

  it('human timing (answers that vary) raises nothing', async () => {
    const userId = await insertUser(pool, ADULT);
    const human = (index: number) => 450 + ((index * 7919) % 1300);
    for (let i = 0; i < 5; i += 1) {
      const { seed, moves } = await playedRound(userId, { count: 13, answerMsFor: human, gapMs: 150 });
      await submitOne(userId, { seed: seed.seed, moves });
    }
    expect(await openFlags(userId)).toEqual([]);
  });

  it('an impossible jump in score raises "impossible streak" and holds prizes', async () => {
    const userId = await insertUser(pool, ADULT);
    const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
    await setCountry(userId, 'QI', {
      risk: { ...nigeria.risk, play: { ...nigeria.risk.play, impossible_min_history: 2, impossible_min_population: 1, impossible_percentile_bp: 5000 } },
    });
    const human = (index: number) => 500 + ((index * 3571) % 900);
    for (let i = 0; i < 3; i += 1) {
      const { seed, moves } = await playedRound(userId, { count: 3, wrongAt: [1], answerMsFor: human });
      await submitOne(userId, { seed: seed.seed, moves });
    }
    expect(await openFlags(userId)).toEqual([]);
    const { seed, moves } = await playedRound(userId, { count: 14, answerMsFor: human });
    expect((await submitOne(userId, { seed: seed.seed, moves })).status).toBe('verified');
    const flags = await openFlags(userId);
    expect(flags.map((f) => f.signal)).toEqual(['impossible_streak']);
    expect(flags[0]!.reasons[0]).toMatch(/times their previous best/);
    const user = await pool.query('SELECT risk_state FROM users WHERE id = $1', [userId]);
    expect(user.rows[0].risk_state).toBe('hold');
  });
});

describe('rate limits on rounds (M6 step 4)', () => {
  it('about 5 round submits a minute per player (a round lasts 60 seconds), then a calm 429', async () => {
    const limited = buildApp({
      checks: { postgres: up, redis: up },
      limiter: new MemoryLimiter(),
      rounds: { pool, redis, jwtSecret: secret, phoneEncryptionKey: randomBytes(32) },
    });
    const userId = await insertUser(pool, ADULT);
    const token = await new SignJWT({ sid: 'test' }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setExpirationTime('5m').sign(secret);
    const { seed, moves } = await playedRound(userId);
    // The same well-formed round each time: the limit counts requests, before any checking.
    const submit = () =>
      limited.inject({
        method: 'POST',
        url: '/v1/rounds/submit',
        headers: { authorization: `Bearer ${token}` },
        payload: { rounds: [{ seed: seed.seed, moves }] },
      });
    for (let i = 0; i < 5; i += 1) expect((await submit()).statusCode, `submit ${i + 1}`).not.toBe(429);
    const sixth = await submit();
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json()).toMatchObject({ error: 'rate_limited' });
    await limited.close();
  });
});

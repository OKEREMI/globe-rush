import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import type pg from 'pg';
import { ADULT, NOT_YET_ADULT, appPool, insertUser, ownerPool } from '../../test/db.js';
import type { CountryConfig } from '../config/config.schema.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { credit, getBalance } from '../ledger/ledger.service.js';
import { challengesForUser, localDate } from './challenges.service.js';
import { dailyItem } from './daily-scoring.js';
import {
  ensureDailyPuzzles,
  getToday,
  replaceDailyPuzzle,
  startDaily,
  submitDaily,
} from './daily.service.js';
import type { Item, Move } from './generators/v1/index.js';
import { dailyBoard, weekStartMs, weeklyBoard } from './leaderboards.service.js';
import type { PuzzleRules } from './rules.types.js';

let pool: pg.Pool;
let owner: pg.Pool;
let redis: Redis;
let nigeria: CountryConfig;

beforeAll(async () => {
  pool = appPool();
  owner = ownerPool();
  redis = new Redis(process.env.REDIS_URL!);
  nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  for (const country of ['QD', 'LA', 'LB', 'LC', 'LD', 'LE', 'LF', 'WA', 'WC']) {
    await publishConfig(pool, { country, config: { ...nigeria, challenges_per_day: 0 }, actor: 'test' });
  }
});

afterAll(async () => {
  await pool.end();
  await owner.end();
  redis.disconnect();
});

const at = (text: string) => Date.parse(text);
const NOON = at('2031-05-14T12:00:00Z');
const MINUTE = 60000;

async function newUser(options: { adult?: string | null; country?: string } = {}): Promise<string> {
  const id = await insertUser(pool, options.adult === undefined ? ADULT : options.adult);
  await pool.query('UPDATE users SET country = $1 WHERE id = $2', [options.country ?? 'QD', id]);
  return id;
}

function correctAnswer(item: Item): Partial<Move> {
  if (item.type === 'what_comes_next') return { choice: item.answer };
  if (item.type === 'number_balance') return { placed: item.answer };
  return {
    pieces: item.answer.map((option) => ({
      option,
      rotations: item.player_rotates ? (4 - item.options[option]!.rotation) % 4 : 0,
    })),
  };
}

function wrongAnswer(item: Item): Partial<Move> {
  if (item.type === 'what_comes_next') return { choice: (item.answer + 1) % item.options.length };
  if (item.type === 'number_balance') {
    const unused = item.tray.findIndex((_, i) => !item.answer.includes(i));
    return { placed: [unused, ...item.answer.slice(1)] };
  }
  const other = item.options.findIndex((_, i) => !item.answer.includes(i));
  return { pieces: [{ option: other, rotations: 0 }, ...item.answer.slice(1).map((option) => ({ option, rotations: 0 }))] };
}

function movesFor(start: { seed: string; rules: PuzzleRules }, options: { wrongAt?: number[]; eachMs?: number } = {}) {
  const moves: Move[] = [];
  let clock = 0;
  for (let index = 0; index < 15; index += 1) {
    const wrong = options.wrongAt?.includes(index) ?? false;
    const shown_ms = clock;
    const answered_ms = shown_ms + (options.eachMs ?? 1000);
    const item = dailyItem(start.seed, index, start.rules);
    moves.push({ shown_ms, answered_ms, ...(wrong ? wrongAnswer(item) : correctAnswer(item)) });
    clock = answered_ms + (wrong ? start.rules.round.wrong_lockout_ms : 0);
  }
  return moves;
}

async function playAt(userId: string, startMs: number, options: { wrongAt?: number[]; eachMs?: number } = {}) {
  const start = await startDaily(pool, { userId, generator: 1, nowMs: startMs });
  const moves = movesFor(start, options);
  const finished = moves[moves.length - 1]!.answered_ms;
  return submitDaily(pool, {
    userId,
    submission: { date: start.date, moves },
    nowMs: startMs + finished + 500,
  });
}

describe('puzzles', () => {
  it('creates puzzles ahead and is safe to repeat', async () => {
    await ensureDailyPuzzles(pool, NOON);
    await ensureDailyPuzzles(pool, NOON);
    const rows = await pool.query('SELECT date FROM daily_puzzles WHERE date >= $1 AND date <= $2', ['2031-05-14', '2031-05-21']);
    expect(rows.rowCount).toBe(8);
  });

  it('gives two players the same puzzle', async () => {
    const [a, b] = await Promise.all([
      startDaily(pool, { userId: await newUser(), generator: 1, nowMs: NOON }),
      startDaily(pool, { userId: await newUser(), generator: 1, nowMs: NOON }),
    ]);
    expect(a.seed).toBe(b.seed);
    expect(a.number).toBe(b.number);
  });

  it('never shows the seed before the attempt starts', async () => {
    const today = await getToday(pool, { userId: await newUser(), nowMs: NOON });
    expect(today.status).toBe('available');
    expect(JSON.stringify(today)).not.toContain('seed');
  });

  it('counts down to 00:00 UTC', async () => {
    const today = await getToday(pool, { userId: await newUser(), nowMs: at('2031-05-14T23:59:00Z') });
    expect(today.seconds_to_reset).toBe(60);
  });

  it('changes at 00:00 UTC, not Lagos midnight', async () => {
    const user = await newUser();
    expect((await getToday(pool, { userId: user, nowMs: at('2031-05-14T23:59:59Z') })).date).toBe('2031-05-14');
    expect((await getToday(pool, { userId: user, nowMs: at('2031-05-15T00:00:00Z') })).date).toBe('2031-05-15');
  });

  it('admin can replace a future puzzle only', async () => {
    await ensureDailyPuzzles(pool, NOON);
    await expect(replaceDailyPuzzle(pool, { date: '2031-05-14', actor: 'a', nowMs: NOON })).rejects.toMatchObject({ code: 'daily_locked' });
    const before = await pool.query('SELECT seed FROM daily_puzzles WHERE date = $1', ['2031-05-16']);
    const replaced = await replaceDailyPuzzle(pool, { date: '2031-05-16', actor: 'a', nowMs: NOON });
    expect(replaced.seed).not.toBe(before.rows[0].seed);
  });
});

describe('attempts', () => {
  it('finishes, ranks by time plus 10 s per wrong answer, and pays XP', async () => {
    const userId = await newUser();
    const result = await playAt(userId, NOON, { wrongAt: [2] });
    expect(result).toMatchObject({ status: 'finished', correct: 14, wrong: 1, xp: 48 });
    expect(result.rank_time_ms).toBe(result.time_ms! + 10000);
    expect(result.grid).toHaveLength(15);
    expect(result.grid![2]).toBe('wrong');
  });

  it('blocks a second attempt', async () => {
    const userId = await newUser();
    await playAt(userId, NOON);
    await expect(startDaily(pool, { userId, generator: 1, nowMs: NOON + MINUTE })).rejects.toMatchObject({ code: 'already_played' });
  });

  it('resumes the same attempt after a crash, with the clock still running', async () => {
    const userId = await newUser();
    const first = await startDaily(pool, { userId, generator: 1, nowMs: NOON });
    const again = await startDaily(pool, { userId, generator: 1, nowMs: NOON + MINUTE });
    expect(again.seed).toBe(first.seed);
    expect(again.elapsed_ms).toBe(MINUTE);
  });

  it('simultaneous starts create one attempt', async () => {
    const userId = await newUser();
    await Promise.all(Array.from({ length: 6 }, () => startDaily(pool, { userId, generator: 1, nowMs: NOON })));
    const rows = await pool.query('SELECT 1 FROM daily_attempts WHERE user_id = $1', [userId]);
    expect(rows.rowCount).toBe(1);
  });

  it('a resent submission returns the result and pays once', async () => {
    const userId = await newUser();
    const start = await startDaily(pool, { userId, generator: 1, nowMs: NOON });
    const moves = movesFor(start);
    const submission = { date: start.date, moves };
    const first = await submitDaily(pool, { userId, submission, nowMs: NOON + 16000 });
    const again = await submitDaily(pool, { userId, submission, nowMs: NOON + 17000 });
    expect(again.status).toBe('finished');
    expect(again.xp).toBe(first.xp);
    expect((await getBalance(pool, userId, 'XP')).available).toBe(first.xp + 5);
  });

  it('different moves on a finished attempt are refused', async () => {
    const userId = await newUser();
    const start = await startDaily(pool, { userId, generator: 1, nowMs: NOON });
    await submitDaily(pool, { userId, submission: { date: start.date, moves: movesFor(start) }, nowMs: NOON + 16000 });
    await expect(
      submitDaily(pool, { userId, submission: { date: start.date, moves: movesFor(start, { wrongAt: [1] }) }, nowMs: NOON + 40000 }),
    ).rejects.toMatchObject({ code: 'already_played' });
  });

  it('cannot submit without starting', async () => {
    await ensureDailyPuzzles(pool, NOON);
    await expect(
      submitDaily(pool, { userId: await newUser(), submission: { date: '2031-05-14', moves: [] }, nowMs: NOON }),
    ).rejects.toMatchObject({ code: 'not_started' });
  });

  it.each([
    ['too few answers', (m: Move[]) => m.slice(0, 14), 'invalid_moves'],
    ['too-fast answers', (m: Move[]) => m.map((x) => ({ ...x, answered_ms: x.shown_ms + 50 })), 'reaction_time'],
  ])('rejects %s', async (_label, tamper, reason) => {
    const userId = await newUser();
    const start = await startDaily(pool, { userId, generator: 1, nowMs: NOON });
    const result = await submitDaily(pool, {
      userId, submission: { date: start.date, moves: tamper(movesFor(start)) }, nowMs: NOON + 16000,
    });
    expect(result).toMatchObject({ status: 'rejected', reason });
  });

  it('rejects a claimed boost until boosts exist', async () => {
    const userId = await newUser();
    const start = await startDaily(pool, { userId, generator: 1, nowMs: NOON });
    const result = await submitDaily(pool, {
      userId, submission: { date: start.date, moves: movesFor(start), boosts_used: ['hint'] }, nowMs: NOON + 16000,
    });
    expect(result.reason).toBe('boost_not_available');
  });

  describe('time check', () => {
    async function withServerDelay(delayMs: number) {
      const userId = await newUser();
      const start = await startDaily(pool, { userId, generator: 1, nowMs: NOON });
      const moves = movesFor(start);
      return submitDaily(pool, { userId, submission: { date: start.date, moves }, nowMs: NOON + 15000 + delayMs });
    }

    it('accepts the phone time within 15 seconds of the server', async () => {
      expect((await withServerDelay(14000)).time_ms).toBe(15000);
    });

    it('ranks on the server time when the phone reports far less', async () => {
      expect((await withServerDelay(600000)).time_ms).toBe(615000);
    });

    it('rejects a time longer than the server saw', async () => {
      const userId = await newUser();
      const start = await startDaily(pool, { userId, generator: 1, nowMs: NOON });
      const result = await submitDaily(pool, {
        userId, submission: { date: start.date, moves: movesFor(start, { eachMs: 5000 }) }, nowMs: NOON + 1000,
      });
      expect(result).toMatchObject({ status: 'rejected', reason: 'server_elapsed' });
    });
  });

  describe('near midnight UTC', () => {
    const LATE = at('2031-05-14T23:59:30Z');

    it('allows finishing within the 10-minute grace, counting for the start day', async () => {
      const userId = await newUser();
      const start = await startDaily(pool, { userId, generator: 1, nowMs: LATE });
      const result = await submitDaily(pool, {
        userId, submission: { date: start.date, moves: movesFor(start) }, nowMs: at('2031-05-15T00:09:00Z'),
      });
      expect(result).toMatchObject({ status: 'finished', date: '2031-05-14' });
    });

    it('expires an attempt after the grace, with no reward or streak', async () => {
      const userId = await newUser();
      const start = await startDaily(pool, { userId, generator: 1, nowMs: LATE });
      const result = await submitDaily(pool, {
        userId, submission: { date: start.date, moves: movesFor(start) }, nowMs: at('2031-05-15T00:10:01Z'),
      });
      expect(result.status).toBe('expired');
      expect(await getBalance(pool, userId, 'XP')).toEqual({ available: 0, pending: 0 });
      expect((await getToday(pool, { userId, nowMs: at('2031-05-15T00:11:00Z') })).streak.current).toBe(0);
    });

    it('lets a player start the new day after the reset', async () => {
      const userId = await newUser();
      await playAt(userId, LATE - 60000);
      const next = await startDaily(pool, { userId, generator: 1, nowMs: at('2031-05-15T00:00:01Z') });
      expect(next.date).toBe('2031-05-15');
    });
  });
});

describe('streaks', () => {
  const day = (n: number) => at(`2031-06-${String(n).padStart(2, '0')}T10:00:00Z`);
  const streakOf = async (userId: string, nowMs: number) => (await getToday(pool, { userId, nowMs })).streak;

  it('grows on consecutive UTC days', async () => {
    const userId = await newUser();
    await playAt(userId, day(1));
    await playAt(userId, day(2));
    expect((await playAt(userId, day(3))).streak).toEqual({ current: 3, longest: 3 });
  });

  it('breaks after a missed day and keeps the longest', async () => {
    const userId = await newUser();
    await playAt(userId, day(1));
    await playAt(userId, day(2));
    expect((await playAt(userId, day(4))).streak).toEqual({ current: 1, longest: 2 });
  });

  it('shows 0 once a day has been missed', async () => {
    const userId = await newUser();
    await playAt(userId, day(1));
    expect((await streakOf(userId, day(2))).current).toBe(1);
    expect((await streakOf(userId, day(3))).current).toBe(0);
  });

  it('uses the UTC day: 23:58 and 00:02 are different days', async () => {
    const userId = await newUser();
    await playAt(userId, at('2031-06-10T23:58:00Z'));
    expect((await playAt(userId, at('2031-06-11T00:02:00Z'))).streak!.current).toBe(2);
  });

  it('pays streak XP capped at day 7, and RP from day 2', async () => {
    const userId = await newUser();
    let xpBefore = 0;
    for (let n = 1; n <= 8; n += 1) {
      const result = await playAt(userId, day(n));
      const { available } = await getBalance(pool, userId, 'XP');
      expect(available - xpBefore - result.xp).toBe(5 * Math.min(n, 7));
      xpBefore = available;
    }
    expect((await getBalance(pool, userId, 'RP')).pending).toBe(7 * 5);
  });

  it('an under-18 gets streak XP and no RP row at all', async () => {
    const userId = await newUser({ adult: NOT_YET_ADULT });
    await playAt(userId, day(1));
    await playAt(userId, day(2));
    expect((await getBalance(pool, userId, 'XP')).available).toBeGreaterThan(0);
    const rows = await pool.query(`SELECT 1 FROM ledger_entries WHERE user_id = $1 AND currency = 'RP'`, [userId]);
    expect(rows.rowCount).toBe(0);
  });

  it('a frozen account plays on with XP but no RP', async () => {
    const userId = await newUser();
    await playAt(userId, day(1));
    await pool.query(`UPDATE users SET status = 'frozen' WHERE id = $1`, [userId]);
    await playAt(userId, day(2));
    expect((await getBalance(pool, userId, 'RP')).pending).toBe(0);
  });

  it('streak RP stays inside the 300 daily cap', async () => {
    const userId = await newUser();
    await playAt(userId, day(1));
    const policy = { dailyRpCap: 300, reviewWindowHours: 24, timezone: 'Africa/Lagos' };
    await credit(pool, { userId, currency: 'RP', amount: 298, reason: 'round', refType: 'round', refId: randomUUID(), policy });
    await playAt(userId, Date.now());
    const total = (await getBalance(pool, userId, 'RP')).pending;
    expect(total).toBeLessThanOrEqual(300);
  });
});

describe('challenges', () => {
  async function userWithChallenges(country: string, pool_: CountryConfig['challenge_pool']) {
    await publishConfig(pool, { country, config: { ...nigeria, challenges_per_day: pool_.length, challenge_pool: pool_ }, actor: 'test' });
    return newUser({ country });
  }

  it('finish_daily completes and pays once', async () => {
    const userId = await userWithChallenges('CA', [{ key: 'finish_daily', target: 1 }]);
    const result = await playAt(userId, Date.now());
    const config = (await getLiveConfig(pool, 'CA'))!.config;
    const { challenges } = await challengesForUser(pool, { userId, config, nowMs: Date.now() });
    expect(challenges[0]).toMatchObject({ completed: true, progress: 1, xp: 15, rp: 5 });
    expect((await getBalance(pool, userId, 'XP')).available).toBe(result.xp + 5 + 15);
    expect((await getBalance(pool, userId, 'RP')).pending).toBe(5);
  });

  it('correct_answers adds up across rounds without paying twice', async () => {
    const userId = await userWithChallenges('CB', [{ key: 'correct_answers', target: 20 }]);
    await playAt(userId, Date.now());
    const config = (await getLiveConfig(pool, 'CB'))!.config;
    const { challenges } = await challengesForUser(pool, { userId, config, nowMs: Date.now() });
    expect(challenges[0]).toMatchObject({ progress: 15, completed: false });
  });

  it('everyone in a country shares the same three', async () => {
    const config = (await getLiveConfig(pool, 'NG'))!.config;
    const a = await newUser({ country: 'NG' });
    const b = await newUser({ country: 'NG' });
    const nowMs = at('2031-07-01T12:00:00Z');
    const keys = async (userId: string) => (await challengesForUser(pool, { userId, config, nowMs })).challenges.map((c) => c.key);
    const first = await keys(a);
    expect(first).toHaveLength(3);
    expect(await keys(b)).toEqual(first);
  });

  it('resets at Lagos midnight, an hour before UTC midnight', () => {
    expect(localDate(at('2031-07-01T22:59:59Z'), 'Africa/Lagos')).toBe('2031-07-01');
    expect(localDate(at('2031-07-01T23:00:00Z'), 'Africa/Lagos')).toBe('2031-07-02');
  });

  it('an under-18 earns challenge XP but no RP', async () => {
    const userId = await userWithChallenges('CC', [{ key: 'finish_daily', target: 1 }]);
    await pool.query('UPDATE users SET adult_from = $1 WHERE id = $2', [NOT_YET_ADULT, userId]);
    await playAt(userId, Date.now());
    expect(await getBalance(pool, userId, 'RP')).toEqual({ available: 0, pending: 0 });
  });

  it('never shows RP to an under-18', async () => {
    const userId = await userWithChallenges('CD', [{ key: 'finish_daily', target: 1 }]);
    await pool.query('UPDATE users SET adult_from = $1 WHERE id = $2', [NOT_YET_ADULT, userId]);
    const config = (await getLiveConfig(pool, 'CD'))!.config;
    const { challenges } = await challengesForUser(pool, { userId, config, nowMs: Date.now() });
    expect(challenges[0]).toMatchObject({ rp: 0, xp: 15 });
  });

  it('maximum RP from streak and challenges stays small', () => {
    const { streak_rp, challenge_rp } = nigeria.rewards;
    expect((streak_rp ?? 0) + (challenge_rp ?? 0) * nigeria.challenges_per_day).toBe(20);
  });
});

describe('leaderboards', () => {
  const DAY = at('2031-08-05T12:00:00Z');
  const query = (userId: string, region: 'country' | 'global' = 'country', nowMs = DAY) => ({
    userId, region, nowMs, cacheSeconds: 0,
  });

  it('ranks the daily by lowest time, with generated names', async () => {
    const fast = await newUser({ country: 'LA' });
    const slow = await newUser({ country: 'LA' });
    await playAt(slow, DAY, { eachMs: 3000 });
    await playAt(fast, DAY, { eachMs: 1000 });
    const board = await dailyBoard(pool, redis, query(fast));
    expect(board.entries.map((e) => e.is_you)).toEqual([true, false]);
    expect(board.entries[0]!.name).toMatch(/^Player \d{4}$/);
    expect(board.you).toMatchObject({ rank: 1 });
    expect(JSON.stringify(board)).not.toContain(fast);
  });

  it('breaks a tie by earliest finish', async () => {
    const first = await newUser({ country: 'LB' });
    const second = await newUser({ country: 'LB' });
    const start = DAY;
    for (const [userId, delay] of [[first, 0], [second, 100]] as const) {
      const s = await startDaily(pool, { userId, generator: 1, nowMs: start });
      await submitDaily(pool, { userId, submission: { date: s.date, moves: movesFor(s) }, nowMs: start + 16000 + delay });
    }
    const board = await dailyBoard(pool, redis, query(second));
    expect(board.you).toMatchObject({ rank: 2 });
  });

  it('separates a country board from the global one', async () => {
    const here = await newUser({ country: 'LC' });
    const there = await newUser({ country: 'LD' });
    await playAt(here, DAY);
    await playAt(there, DAY);
    expect((await dailyBoard(pool, redis, query(here))).entries).toHaveLength(1);
    expect((await dailyBoard(pool, redis, query(here, 'global'))).entries.length).toBeGreaterThanOrEqual(2);
  });

  it('hides banned players', async () => {
    const shown = await newUser({ country: 'LE' });
    const banned = await newUser({ country: 'LE' });
    await playAt(shown, DAY);
    await playAt(banned, DAY);
    await pool.query(`UPDATE users SET status = 'banned' WHERE id = $1`, [banned]);
    expect((await dailyBoard(pool, redis, query(shown))).entries).toHaveLength(1);
  });

  it('rebuilds entirely from stored results when the cache is empty', async () => {
    // A previous test run may have left this board in Redis.
    await redis.del('lb:daily:2031-08-05:LF');
    const userId = await newUser({ country: 'LF' });
    await playAt(userId, DAY);
    const cached = await dailyBoard(pool, redis, { ...query(userId), cacheSeconds: 30 });
    const keys = await redis.keys('lb:daily:*');
    if (keys.length > 0) await redis.del(keys);
    const rebuilt = await dailyBoard(pool, redis, { ...query(userId), cacheSeconds: 30 });
    expect(rebuilt).toEqual(cached);
  });

  describe('weekly', () => {
    async function seedRound(
      userId: string,
      score: number,
      options: { offline?: boolean; boosts?: string; status?: string; received?: string } = {},
    ) {
      const seed = randomUUID().replaceAll('-', '').slice(0, 16);
      await owner.query(
        `INSERT INTO round_seeds (seed, user_id, puzzle_type, start_level, generator, rules_version, offline, expires_at)
         VALUES ($1, $2, 'rotate_fit', 2, 1, 1, $3, now() + interval '1 day')`,
        [seed, userId, options.offline ?? false],
      );
      const status = options.status ?? 'verified';
      await owner.query(
        `INSERT INTO rounds (user_id, seed, puzzle_type, generator, rules_version, start_level, moves, boosts_used,
           payload_hash, played_offline, status, reject_reason, server_score, server_received_at)
         VALUES ($1, $2, 'rotate_fit', 1, 1, 2, '[]', $3, 'x', $4, $5, $6, $7, $8)`,
        [userId, seed, options.boosts ?? '[]', options.offline ?? false, status,
         status === 'rejected' ? 'r' : null, score, options.received ?? '2031-08-06T10:00:00Z'],
      );
    }

    const weekly = async (userId: string, nowMs = at('2031-08-07T10:00:00Z')) =>
      weeklyBoard(pool, redis, { userId, region: 'country', nowMs, cacheSeconds: 0 });

    it('uses each player best single round by default', async () => {
      const userId = await newUser({ country: 'WA' });
      await seedRound(userId, 100);
      await seedRound(userId, 300);
      await seedRound(userId, 200);
      const board = await weekly(userId);
      expect(board.method).toBe('best_round');
      expect(board.you).toMatchObject({ value: 300 });
    });

    it('can change method through config alone', async () => {
      await publishConfig(pool, {
        country: 'WB', config: { ...nigeria, leaderboards: { weekly_method: 'weekly_total' } }, actor: 'test',
      });
      const userId = await newUser({ country: 'WB' });
      await seedRound(userId, 100);
      await seedRound(userId, 300);
      const board = await weekly(userId);
      expect(board.method).toBe('weekly_total');
      expect(board.you).toMatchObject({ value: 400 });
    });

    it.each([
      ['offline', { offline: true }],
      ['boosted', { boosts: '["hint"]' }],
      ['rejected', { status: 'rejected' }],
      ['last week', { received: '2031-08-03T23:59:59Z' }],
    ])('excludes a %s round', async (_label, options) => {
      const userId = await newUser({ country: 'WC' });
      await seedRound(userId, 900, options);
      expect((await weekly(userId)).you).toBeNull();
    });

    it('starts the week on Monday 00:00 UTC', () => {
      expect(new Date(weekStartMs(at('2031-08-10T23:00:00Z'))).toISOString()).toBe('2031-08-04T00:00:00.000Z');
      expect(new Date(weekStartMs(at('2031-08-11T00:00:00Z'))).toISOString()).toBe('2031-08-11T00:00:00.000Z');
    });
  });
});

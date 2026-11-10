import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { Redis } from 'ioredis';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, NOT_YET_ADULT, appPool, insertUser, ownerPool } from '../../test/db.js';
import { getLiveConfig, publishConfig } from '../config/config.service.js';
import { AdmobKeyStore, DevSsvSigner } from '../ads/ssv.js';
import { generate, type Item, type Move } from './generators/v1/index.js';
import { weeklyBoard } from './leaderboards.service.js';
import { rulesByVersion } from './rules.service.js';
import { submitRounds, type StartedRound } from './rounds.service.js';
import { replayRound } from './scoring.js';

const secret = randomBytes(32);
const up = async () => {};
const KEY_ID = '777';
const google = new DevSsvSigner(
  KEY_ID,
  generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString(),
);
const COUNTRY = 'QL';
const RP_PER_ROUND = 5;
const CHALLENGE_COUNTRY = 'QH';

let pool: pg.Pool;
let owner: pg.Pool;
let redis: Redis;
let app: FastifyInstance;
let offsetMs = 0;

beforeAll(async () => {
  pool = appPool();
  owner = ownerPool();
  redis = new Redis(process.env.REDIS_URL!);
  const keyStore = new AdmobKeyStore(async () => [
    { keyId: KEY_ID, pem: google.publicKey.export({ type: 'spki', format: 'pem' }).toString() },
  ]);
  app = buildApp({
    checks: { postgres: up, redis: up },
    rounds: { pool, redis, jwtSecret: secret, phoneEncryptionKey: randomBytes(32), boardCacheSeconds: 0 },
    ads: { pool, jwtSecret: secret, ssv: { keyStore, adUnits: null }, now: () => Date.now() + offsetMs },
  });
  const nigeria = (await getLiveConfig(pool, 'NG'))!.config;
  await publishConfig(pool, {
    country: COUNTRY,
    config: {
      ...nigeria,
      challenges_per_day: 0,
      daily_rewarded_views: 50,
      boost_rules: { ...nigeria.boost_rules, open_tokens_max: 5 },
      rewards: { ...nigeria.rewards, rp_per_round: RP_PER_ROUND },
    },
    actor: 'test',
  });
  // One challenge a day, "reach a combo of 3", paying RP.
  await publishConfig(pool, {
    country: CHALLENGE_COUNTRY,
    config: {
      ...nigeria,
      challenges_per_day: 1,
      challenge_pool: [{ key: 'reach_combo', target: 3 }],
      daily_rewarded_views: 50,
      rewards: { ...nigeria.rewards, challenge_rp: 5, challenge_xp: 15 },
    },
    actor: 'test',
  });
});

afterAll(async () => {
  await app.close();
  await pool.end();
  await owner.end();
  redis.disconnect();
});

async function newUser(adultFrom: string = ADULT, country = COUNTRY): Promise<string> {
  const userId = await insertUser(pool, adultFrom);
  await pool.query('UPDATE users SET country = $2 WHERE id = $1', [userId, country]);
  return userId;
}

const headers = async (userId: string) => ({
  authorization: `Bearer ${await new SignJWT({ sid: randomUUID() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setExpirationTime('5m')
    .sign(secret)}`,
});

async function post(userId: string, url: string, payload?: object) {
  return app.inject({ method: 'POST', url, headers: await headers(userId), payload });
}

/** AdMob calls back for a token: signed like Google signs it. */
async function verifyVideo(userId: string, token: string) {
  const query = google.signedQuery({
    ad_network: '1',
    ad_unit: 'unit',
    custom_data: token,
    reward_amount: '1',
    reward_item: 'boost',
    timestamp: String(Date.now() + offsetMs),
    transaction_id: randomUUID(),
    user_id: userId,
  });
  const response = await app.inject({ method: 'GET', url: `/v1/callbacks/ads/admob?${query}` });
  return response.json().outcome as string;
}

async function grantBoost(userId: string, reward: string) {
  const response = await post(userId, '/v1/ads/reward-token', { reward });
  expect(response.statusCode).toBe(200);
  expect(await verifyVideo(userId, response.json().token)).toBe('accepted');
}

async function startRound(userId: string, boosts: string[] = []): Promise<StartedRound> {
  const response = await post(userId, '/v1/rounds/start', {
    generator: 1,
    puzzle_type: 'what_comes_next',
    ...(boosts.length ? { use_boosts: boosts } : {}),
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as StartedRound;
}

function rightMove(item: Item): Partial<Move> {
  return item.type === 'what_comes_next' ? { choice: item.answer } : {};
}

function wrongMove(item: Item): Partial<Move> {
  return item.type === 'what_comes_next' ? { choice: (item.answer + 1) % item.options.length } : {};
}

/** Builds moves: 'r' right, 'w' wrong, 'h' right with a hint. */
async function play(seed: StartedRound, pattern: string, answerMs = 600): Promise<Move[]> {
  const { rules } = await rulesByVersion(pool, seed.rules_version);
  const moves: Move[] = [];
  let clock = 0;
  for (const [index, kind] of [...pattern].entries()) {
    const level = replayRound(
      { seed: seed.seed, type: seed.puzzle_type, start_level: seed.start_level, moves },
      rules,
    ).next_level;
    const item = generate(seed.puzzle_type, seed.seed, index, level, rules);
    const previousWrong = pattern[index - 1] === 'w';
    const shown_ms = clock + (previousWrong ? rules.round.wrong_lockout_ms : 0);
    const answered_ms = shown_ms + answerMs;
    moves.push({
      shown_ms,
      answered_ms,
      ...(kind === 'w' ? wrongMove(item) : rightMove(item)),
      ...(kind === 'h' ? { hinted: true } : {}),
    });
    clock = answered_ms;
  }
  return moves;
}

/** Lets a round of this length fit the server clock. */
async function age(seed: string, seconds = 120) {
  await owner.query(
    `UPDATE round_seeds SET issued_at = issued_at - make_interval(secs => $2) WHERE seed = $1`,
    [seed, seconds],
  );
}

async function submit(userId: string, seed: string, moves: Move[], boosts_used?: string[]) {
  return (await submitRounds(pool, userId, [{ seed, moves, ...(boosts_used ? { boosts_used } : {}) }]))[0]!;
}

async function continueRound(userId: string, seed: string) {
  const offer = await post(userId, `/v1/rounds/${seed}/continue-offer`);
  expect(offer.statusCode, offer.body).toBe(200);
  expect(offer.json()).toMatchObject({ source: 'admob', lives: 2 });
  expect(await verifyVideo(userId, offer.json().token)).toBe('accepted');
  const done = await post(userId, `/v1/rounds/${seed}/continue`);
  expect(done.statusCode, done.body).toBe(200);
  expect(done.json()).toEqual({ lives_added: 2 });
}

async function rpRows(userId: string): Promise<number> {
  const result = await pool.query(
    `SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1 AND currency = 'RP'`,
    [userId],
  );
  return result.rows[0].n;
}

async function storedRound(seed: string) {
  const result = await pool.query(
    'SELECT boosts_used, continues, game_over_move, ranked_score, server_score FROM rounds WHERE seed = $1',
    [seed],
  );
  return result.rows[0];
}

describe('lives', () => {
  it('new seeds carry the lives rules from config', async () => {
    const seed = await startRound(await newUser());
    expect(seed).toMatchObject({ lives: 3, continue_lives: 2, max_continues: 1, round_ms: 60000, hints: 0 });
  });

  it('the third wrong answer ends the round, and it still counts fully', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await age(seed.seed);
    const outcome = await submit(userId, seed.seed, await play(seed, 'rrwwrw'));
    expect(outcome).toMatchObject({ status: 'verified', continued: false });
    expect(await storedRound(seed.seed)).toMatchObject({ game_over_move: 5, continues: 0 });
    expect(await rpRows(userId)).toBe(1);
  });

  it('moves after Game Over without a continue reject the round', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await age(seed.seed);
    const outcome = await submit(userId, seed.seed, await play(seed, 'wwwr'));
    expect(outcome).toMatchObject({ status: 'rejected', reason: 'moves_after_game_over' });
  });

  it('a config change after issue never changes that round', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await owner.query(`UPDATE round_seeds SET lives = 3 WHERE seed = $1`, [seed.seed]);
    await age(seed.seed);
    const nigeria = (await getLiveConfig(pool, COUNTRY))!.config;
    await publishConfig(pool, { country: COUNTRY, config: { ...nigeria, lives_per_round: 1 }, actor: 'test' });
    try {
      expect((await submit(userId, seed.seed, await play(seed, 'rwwr'))).status).toBe('verified');
      expect((await startRound(userId)).lives).toBe(1);
    } finally {
      await publishConfig(pool, { country: COUNTRY, config: nigeria, actor: 'test' });
    }
  });

  it('seeds from before lives existed verify as before', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await owner.query(
      `UPDATE round_seeds SET lives = NULL, continue_lives = NULL, max_continues = NULL WHERE seed = $1`,
      [seed.seed],
    );
    await age(seed.seed);
    expect((await submit(userId, seed.seed, await play(seed, 'wwwwr'))).status).toBe('verified');
  });
});

describe('continue after Game Over', () => {
  it('adds 2 lives; RP and rank come only from the moves before Game Over', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await continueRound(userId, seed.seed);
    await age(seed.seed);
    const moves = await play(seed, 'rrwwwrrw');
    const outcome = await submit(userId, seed.seed, moves);
    expect(outcome).toMatchObject({ status: 'verified', continued: true, correct: 4 });
    const { rules } = await rulesByVersion(pool, seed.rules_version);
    const full = replayRound(
      { seed: seed.seed, type: seed.puzzle_type, start_level: seed.start_level, moves, combo_reset_at: 5 },
      rules,
    );
    const before = full.items.slice(0, 5).reduce((sum, item) => sum + item.points, 0);
    expect(outcome.score).toBe(full.score);
    expect(outcome.ranked_score).toBe(before);
    expect(outcome.ranked_score).toBeLessThan(outcome.score);
    expect(await storedRound(seed.seed)).toMatchObject({ continues: 1, game_over_move: 4, ranked_score: before });
    // XP counts all 4 right answers; RP is paid because 2 came before Game Over.
    expect(outcome.xp).toBe(10 + 2 * 4);
    expect(await rpRows(userId)).toBe(1);

    const board = await weeklyBoard(pool, redis, {
      userId,
      region: 'country',
      nowMs: Date.now(),
      cacheSeconds: 0,
    });
    expect(board.you?.value).toBe(before);
  });

  it('the combo restarts after a continue', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await continueRound(userId, seed.seed);
    await age(seed.seed);
    const moves = await play(seed, 'rrwwwrr');
    const outcome = await submit(userId, seed.seed, moves);
    const { rules } = await rulesByVersion(pool, seed.rules_version);
    const withReset = replayRound(
      { seed: seed.seed, type: seed.puzzle_type, start_level: seed.start_level, moves, combo_reset_at: 5 },
      rules,
    );
    expect(outcome.score).toBe(withReset.score);
  });

  it('right answers only after a continue earn XP but no RP', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await continueRound(userId, seed.seed);
    await age(seed.seed);
    const outcome = await submit(userId, seed.seed, await play(seed, 'wwwrrr'));
    expect(outcome).toMatchObject({ status: 'verified', continued: true, ranked_score: 0 });
    expect(outcome.xp).toBeGreaterThan(0);
    expect(await rpRows(userId)).toBe(0);
  });

  it('allows one continue per round; moves after a second Game Over reject the round', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await continueRound(userId, seed.seed);
    const again = await post(userId, `/v1/rounds/${seed.seed}/continue-offer`);
    expect(again.json().error).toBe('continue_used');
    await age(seed.seed);
    const outcome = await submit(userId, seed.seed, await play(seed, 'wwwwwr'));
    expect(outcome).toMatchObject({ status: 'rejected', reason: 'moves_after_game_over' });
  });

  it('refuses a continue before the video is verified, or with another round\'s video', async () => {
    const userId = await newUser();
    const a = await startRound(userId);
    const b = await startRound(userId);
    const offerA = await post(userId, `/v1/rounds/${a.seed}/continue-offer`);
    expect((await post(userId, `/v1/rounds/${a.seed}/continue`)).json().error).toBe('video_not_verified');
    expect(await verifyVideo(userId, offerA.json().token)).toBe('accepted');
    expect((await post(userId, `/v1/rounds/${b.seed}/continue`)).json().error).toBe('no_offer');
    await post(userId, `/v1/rounds/${b.seed}/continue-offer`);
    expect((await post(userId, `/v1/rounds/${b.seed}/continue`)).json().error).toBe('video_not_verified');
  });

  it('a replayed callback can\'t continue twice', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    const offer = await post(userId, `/v1/rounds/${seed.seed}/continue-offer`);
    const query = google.signedQuery({
      ad_network: '1',
      ad_unit: 'unit',
      custom_data: offer.json().token,
      reward_amount: '1',
      reward_item: 'boost',
      timestamp: String(Date.now()),
      transaction_id: randomUUID(),
      user_id: userId,
    });
    const first = await app.inject({ method: 'GET', url: `/v1/callbacks/ads/admob?${query}` });
    const replay = await app.inject({ method: 'GET', url: `/v1/callbacks/ads/admob?${query}` });
    expect([first.json().outcome, replay.json().outcome]).toEqual(['accepted', 'duplicate']);
    expect((await post(userId, `/v1/rounds/${seed.seed}/continue`)).statusCode).toBe(200);
    expect((await post(userId, `/v1/rounds/${seed.seed}/continue`)).json().error).toBe('continue_used');
  });

  it('refuses a continue on an offline, finished or too-long-paused round', async () => {
    const userId = await newUser();
    const offline = await app.inject({
      method: 'GET',
      url: '/v1/rounds/offline-seeds?generator=1',
      headers: await headers(userId),
    });
    const offlineSeed = offline.json().seeds[0].seed as string;
    expect((await post(userId, `/v1/rounds/${offlineSeed}/continue-offer`)).json().error).toBe(
      'continue_offline',
    );

    const done = await startRound(userId);
    await age(done.seed);
    await submit(userId, done.seed, await play(done, 'rrr'));
    expect((await post(userId, `/v1/rounds/${done.seed}/continue-offer`)).json().error).toBe('round_finished');

    const slow = await startRound(userId);
    const offer = await post(userId, `/v1/rounds/${slow.seed}/continue-offer`);
    expect(await verifyVideo(userId, offer.json().token)).toBe('accepted');
    offsetMs = 181000;
    try {
      expect((await post(userId, `/v1/rounds/${slow.seed}/continue`)).json().error).toBe('pause_too_long');
    } finally {
      offsetMs = 0;
    }
  });

  it('never writes a ledger row for the video itself', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await continueRound(userId, seed.seed);
    const rows = await pool.query('SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1', [userId]);
    expect(rows.rows[0].n).toBe(0);
  });
});

describe('boosts in Quick Rounds', () => {
  it('+10 seconds allows a 70-second round, earns XP only and never ranks', async () => {
    const userId = await newUser();
    await grantBoost(userId, 'plus_seconds');
    const seed = await startRound(userId, ['plus_seconds']);
    expect(seed.round_ms).toBe(70000);
    await age(seed.seed);
    const moves = await play(seed, 'rrr');
    moves[2] = { ...moves[2]!, shown_ms: 64000, answered_ms: 65000 };
    const outcome = await submit(userId, seed.seed, moves);
    expect(outcome.status).toBe('verified');
    expect(outcome.xp).toBeGreaterThan(0);
    expect(await rpRows(userId)).toBe(0);
    expect(await storedRound(seed.seed)).toMatchObject({ boosts_used: ['plus_seconds'] });
    const board = await weeklyBoard(pool, redis, { userId, region: 'country', nowMs: Date.now(), cacheSeconds: 0 });
    expect(board.you).toBeNull();
  });

  it('a 65-second round without the boost is rejected', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    await age(seed.seed);
    const moves = await play(seed, 'rrr');
    moves[2] = { ...moves[2]!, shown_ms: 64000, answered_ms: 65000 };
    expect(await submit(userId, seed.seed, moves)).toMatchObject({ reason: 'round_length' });
  });

  it('a hint allows exactly one hinted move', async () => {
    const userId = await newUser();
    await grantBoost(userId, 'hint');
    const seed = await startRound(userId, ['hint']);
    expect(seed.hints).toBe(1);
    await age(seed.seed);
    expect((await submit(userId, seed.seed, await play(seed, 'rhr'))).status).toBe('verified');
    expect(await rpRows(userId)).toBe(0);

    const plain = await startRound(userId);
    await age(plain.seed);
    expect(await submit(userId, plain.seed, await play(plain, 'rh'))).toMatchObject({
      reason: 'hint_not_available',
    });
  });

  it('a boost must be held to start, and a claimed boost must have been spent', async () => {
    const userId = await newUser();
    expect((await post(userId, '/v1/rounds/start', { generator: 1, use_boosts: ['hint'] })).json().error).toBe(
      'no_boost',
    );
    const seed = await startRound(userId);
    await age(seed.seed);
    expect(await submit(userId, seed.seed, await play(seed, 'rr'), ['plus_seconds'])).toMatchObject({
      reason: 'boost_not_available',
    });
  });

  it('the server counts a spent boost even when the app leaves it out', async () => {
    const userId = await newUser();
    await grantBoost(userId, 'plus_seconds');
    const seed = await startRound(userId, ['plus_seconds']);
    await age(seed.seed);
    await submit(userId, seed.seed, await play(seed, 'rrr'));
    expect(await storedRound(seed.seed)).toMatchObject({ boosts_used: ['plus_seconds'] });
    expect(await rpRows(userId)).toBe(0);
  });
});

describe('Rule 1 end to end', () => {
  it('an unboosted round pays RP; the same play with an ad boost pays none', async () => {
    const plainUser = await newUser();
    const plain = await startRound(plainUser);
    await age(plain.seed);
    await submit(plainUser, plain.seed, await play(plain, 'rrr'));
    expect(await rpRows(plainUser)).toBe(1);

    const boostedUser = await newUser();
    await grantBoost(boostedUser, 'hint');
    const boosted = await startRound(boostedUser, ['hint']);
    await age(boosted.seed);
    await submit(boostedUser, boosted.seed, await play(boosted, 'rrr'));
    expect(await rpRows(boostedUser)).toBe(0);
  });

  it('under-18s get no round RP', async () => {
    const userId = await newUser(NOT_YET_ADULT);
    const seed = await startRound(userId);
    await age(seed.seed);
    await submit(userId, seed.seed, await play(seed, 'rrr'));
    expect(await rpRows(userId)).toBe(0);
  });
});

describe('streak save', () => {
  const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

  it('keeps the streak without adding to it, pays nothing, and once a week only', async () => {
    const userId = await newUser();
    await pool.query(
      `INSERT INTO streaks (user_id, current, longest, last_played_date) VALUES ($1, 6, 9, $2)`,
      [userId, day(-2)],
    );
    expect((await post(userId, '/v1/streak/save')).json().error).toBe('no_boost');
    await grantBoost(userId, 'streak_save');
    const saved = await post(userId, '/v1/streak/save');
    expect(saved.json()).toEqual({ current: 6, longest: 9, saved_day: day(-1) });
    const streak = await pool.query('SELECT last_played_date::text AS d FROM streaks WHERE user_id = $1', [userId]);
    expect(streak.rows[0].d).toBe(day(-1));
    const ledger = await pool.query('SELECT count(*)::int AS n FROM ledger_entries WHERE user_id = $1', [userId]);
    expect(ledger.rows[0].n).toBe(0);

    await pool.query('UPDATE streaks SET last_played_date = $2 WHERE user_id = $1', [userId, day(-2)]);
    expect((await post(userId, '/v1/ads/reward-token', { reward: 'streak_save' })).json().error).toBe(
      'streak_save_used_recently',
    );
  });
});

describe('Daily Puzzle', () => {
  it('refuses hinted moves', async () => {
    const userId = await newUser();
    const date = new Date().toISOString().slice(0, 10);
    const move = { shown_ms: 0, answered_ms: 500, choice: 0 };
    const hinted = await post(userId, '/v1/daily/submit', { date, moves: [{ ...move, hinted: true }] });
    expect(hinted.statusCode).toBe(400);
    expect(hinted.json()).toMatchObject({ error: 'invalid_input', rule: 'additionalProperties' });
    // Without the hint the same body passes validation (and fails later for having no attempt).
    const plain = await post(userId, '/v1/daily/submit', { date, moves: [move] });
    expect(plain.statusCode).not.toBe(400);
  });
});

describe('challenges never pay for ad-assisted play (Rule 1)', () => {
  async function challengeRp(userId: string): Promise<number> {
    const result = await pool.query(
      `SELECT count(*)::int AS n FROM ledger_entries
       WHERE user_id = $1 AND currency = 'RP' AND reason = 'challenge'`,
      [userId],
    );
    return result.rows[0].n;
  }

  it('a combo built only after a continue completes no challenge', async () => {
    const userId = await newUser(ADULT, CHALLENGE_COUNTRY);
    const seed = await startRound(userId);
    await continueRound(userId, seed.seed);
    await age(seed.seed);
    const outcome = await submit(userId, seed.seed, await play(seed, 'wwwrrrr'));
    expect(outcome).toMatchObject({ status: 'verified', continued: true });
    expect(outcome.best_combo).toBe(4);
    expect(await challengeRp(userId)).toBe(0);
  });

  it('a boosted round moves no challenge', async () => {
    const userId = await newUser(ADULT, CHALLENGE_COUNTRY);
    await grantBoost(userId, 'hint');
    const seed = await startRound(userId, ['hint']);
    await age(seed.seed);
    await submit(userId, seed.seed, await play(seed, 'rrrr'));
    const progress = await pool.query('SELECT count(*)::int AS n FROM challenge_progress WHERE user_id = $1', [
      userId,
    ]);
    expect(progress.rows[0].n).toBe(0);
    expect(await challengeRp(userId)).toBe(0);
  });

  it('the same combo in a plain round still pays the challenge', async () => {
    const userId = await newUser(ADULT, CHALLENGE_COUNTRY);
    const seed = await startRound(userId);
    await age(seed.seed);
    await submit(userId, seed.seed, await play(seed, 'rrrr'));
    expect(await challengeRp(userId)).toBe(1);
  });

  it('moves before Game Over still count toward challenges', async () => {
    const userId = await newUser(ADULT, CHALLENGE_COUNTRY);
    const seed = await startRound(userId);
    await continueRound(userId, seed.seed);
    await age(seed.seed);
    await submit(userId, seed.seed, await play(seed, 'rrrwwwr'));
    expect(await challengeRp(userId)).toBe(1);
  });
});

describe('open offers from unfinished videos (found in the phone test)', () => {
  it('an unused continue offer never blocks a boost video, and ends when its round is submitted', async () => {
    const userId = await newUser();
    const seed = await startRound(userId);
    const offer = await post(userId, `/v1/rounds/${seed.seed}/continue-offer`);
    expect(offer.statusCode).toBe(200);
    // Two boost offers left open (videos that never finished), plus the continue.
    expect((await post(userId, '/v1/ads/reward-token', { reward: 'hint' })).statusCode).toBe(200);
    expect((await post(userId, '/v1/ads/reward-token', { reward: 'plus_seconds' })).statusCode).toBe(200);
    // Asking for the same boost again reuses its offer instead of being refused.
    expect((await post(userId, '/v1/ads/reward-token', { reward: 'hint' })).statusCode).toBe(200);

    await age(seed.seed);
    await submit(userId, seed.seed, await play(seed, 'rrr'));
    const status = await pool.query('SELECT status, reject_reason FROM ad_views WHERE token = $1', [
      offer.json().token,
    ]);
    expect(status.rows[0]).toEqual({ status: 'expired', reject_reason: 'round_finished' });
  });
});

import { createHash, randomBytes, randomInt } from 'node:crypto';
import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';
import { getLiveConfig, toCreditPolicy } from '../config/config.service.js';
import { creditInTransaction } from '../ledger/ledger.service.js';
import { latestRules, rulesByVersion, type VersionedRules } from './rules.service.js';
import { PUZZLE_TYPES, type PuzzleRules, type PuzzleType } from './rules.types.js';
import { levelForRating, starsFor, updatedRating, type ReplayResult } from './scoring.js';
import { advanceChallenges } from './challenges.service.js';
import { weeklyRankOf } from './leaderboards.service.js';
import { verifyRound, type Submission } from './verify.js';

type Db = pg.Pool | pg.PoolClient;

export interface IssuedSeed {
  seed: string;
  puzzle_type: PuzzleType;
  start_level: number;
  generator: number;
  rules_version: number;
  expires_at: string;
}

export interface RoundOutcome {
  seed: string;
  status: 'verified' | 'rejected';
  reason?: string;
  score: number;
  correct: number;
  attempted: number;
  accuracy_bp: number;
  best_combo: number;
  stars: number;
  xp: number;
  new_best: boolean;
  played_offline: boolean;
  /** Only for online rounds, which are the only ones ranked. */
  weekly_rank?: number | null;
}

export async function configForUser(db: Db, userId: string): Promise<CountryConfig> {
  const user = await db.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [
    userId,
  ]);
  const country = user.rows[0]?.country;
  const live = country ? await getLiveConfig(db, country) : null;
  if (!live) {
    throw new Error(`No config for user ${userId}`);
  }
  return live.config;
}

function enabledTypes(config: CountryConfig): PuzzleType[] {
  return PUZZLE_TYPES.filter((type) => config.puzzle_types[type]);
}

function assertGenerator(config: CountryConfig, generator: number): void {
  if (generator < config.min_generator_version) {
    throw new AuthError('update_required', 426);
  }
}

async function ratingOf(db: Db, userId: string, type: PuzzleType, rules: PuzzleRules) {
  const result = await db.query<{ rating_x100: number; rounds_played: number }>(
    'SELECT rating_x100, rounds_played FROM skill_ratings WHERE user_id = $1 AND puzzle_type = $2',
    [userId, type],
  );
  return result.rows[0] ?? { rating_x100: rules.rating.start_x100, rounds_played: 0 };
}

async function issueSeed(
  db: Db,
  input: {
    userId: string;
    type: PuzzleType;
    rules: VersionedRules;
    offline: boolean;
    ttlDays: number;
  },
): Promise<IssuedSeed> {
  const { rating_x100 } = await ratingOf(db, input.userId, input.type, input.rules.rules);
  const result = await db.query<IssuedSeed>(
    `INSERT INTO round_seeds
       (seed, user_id, puzzle_type, start_level, generator, rules_version, offline, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(days => $8))
     RETURNING seed, puzzle_type, start_level, generator, rules_version, expires_at`,
    [
      randomBytes(8).toString('hex'),
      input.userId,
      input.type,
      levelForRating(input.rules.rules, rating_x100),
      input.rules.generator,
      input.rules.rules_version,
      input.offline,
      input.ttlDays,
    ],
  );
  return result.rows[0]!;
}

export async function startRound(
  pool: pg.Pool,
  input: { userId: string; generator: number; type?: PuzzleType },
): Promise<IssuedSeed> {
  const config = await configForUser(pool, input.userId);
  assertGenerator(config, input.generator);
  const enabled = enabledTypes(config);
  if (enabled.length === 0) throw new AuthError('no_puzzle_types', 409);
  if (input.type && !enabled.includes(input.type)) throw new AuthError('puzzle_type_disabled', 409);
  const type = input.type ?? enabled[randomInt(enabled.length)]!;
  return issueSeed(pool, {
    userId: input.userId,
    type,
    rules: await latestRules(pool, input.generator),
    offline: false,
    ttlDays: config.offline_seed_ttl_days,
  });
}

async function outstandingSeeds(db: Db, userId: string): Promise<IssuedSeed[]> {
  const result = await db.query<IssuedSeed>(
    `SELECT seed, puzzle_type, start_level, generator, rules_version, expires_at
     FROM round_seeds
     WHERE user_id = $1 AND offline AND used_at IS NULL AND expires_at > now()
     ORDER BY issued_at, seed`,
    [userId],
  );
  return result.rows;
}

/** Tops up to the limit, so unused seeds can never pile up. */
export function offlineSeeds(
  pool: pg.Pool,
  input: { userId: string; generator: number },
): Promise<{ seeds: IssuedSeed[]; rules: Record<string, PuzzleRules> }> {
  return withTransaction(pool, async (client) => {
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [input.userId]);
    const config = await configForUser(client, input.userId);
    assertGenerator(config, input.generator);
    const seeds = await outstandingSeeds(client, input.userId);
    const enabled = enabledTypes(config);
    if (enabled.length > 0) {
      const latest = await latestRules(client, input.generator);
      for (let n = seeds.length; n < config.offline_seed_limit; n += 1) {
        seeds.push(
          await issueSeed(client, {
            userId: input.userId,
            type: enabled[n % enabled.length]!,
            rules: latest,
            offline: true,
            ttlDays: config.offline_seed_ttl_days,
          }),
        );
      }
    }
    const rules: Record<string, PuzzleRules> = {};
    for (const version of new Set(seeds.map((seed) => seed.rules_version))) {
      rules[version] = (await rulesByVersion(client, version)).rules;
    }
    return { seeds, rules };
  });
}

function payloadHash(submission: Submission): string {
  const { seed, moves, boosts_used } = submission;
  return createHash('sha256')
    .update(JSON.stringify({ seed, moves, boosts_used: boosts_used ?? [] }))
    .digest('hex');
}

function xpFor(config: CountryConfig, correct: number): number {
  const { xp_per_round, xp_per_correct, xp_round_cap, xp_min_correct } = config.rewards;
  if (xp_per_round === null || xp_per_correct === null || xp_round_cap === null) return 0;
  if (correct < (xp_min_correct ?? 0)) return 0;
  return Math.min(xp_round_cap, xp_per_round + xp_per_correct * correct);
}

interface SeedRow {
  seed: string;
  user_id: string;
  puzzle_type: PuzzleType;
  start_level: number;
  generator: number;
  rules_version: number;
  offline: boolean;
  issued_at: Date;
  expires_at: Date;
  used_at: Date | null;
}

const EMPTY_SCORE = {
  score: 0,
  correct: 0,
  attempted: 0,
  accuracy_bp: 0,
  best_combo: 0,
  stars: 0,
  xp: 0,
  new_best: false,
};

function rejected(seed: string, reason: string, playedOffline: boolean): RoundOutcome {
  return { seed, status: 'rejected', reason, played_offline: playedOffline, ...EMPTY_SCORE };
}

interface StoredRound {
  id: string;
  status: 'verified' | 'rejected';
  reject_reason: string | null;
  server_score: number;
  correct: number;
  attempted: number;
  accuracy_bp: number;
  best_combo: number;
  stars: number;
  xp: number;
  new_best: boolean;
  played_offline: boolean;
  payload_hash: string;
}

function outcomeFrom(seed: string, row: StoredRound): RoundOutcome {
  return {
    seed,
    status: row.status,
    ...(row.reject_reason ? { reason: row.reject_reason } : {}),
    score: row.server_score,
    correct: row.correct,
    attempted: row.attempted,
    accuracy_bp: row.accuracy_bp,
    best_combo: row.best_combo,
    stars: row.stars,
    xp: row.xp,
    new_best: row.new_best,
    played_offline: row.played_offline,
  };
}

async function storeRound(
  client: pg.PoolClient,
  seed: SeedRow,
  submission: Submission,
  hash: string,
  outcome: RoundOutcome,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO rounds
       (user_id, seed, puzzle_type, generator, rules_version, start_level, moves, boosts_used,
        payload_hash, played_offline, client_started_ms, client_ended_ms, monotonic_ms, status,
        reject_reason, server_score, correct, attempted, accuracy_bp, best_combo, stars, xp, new_best)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
     RETURNING id`,
    [
      seed.user_id, seed.seed, seed.puzzle_type, seed.generator, seed.rules_version,
      seed.start_level, JSON.stringify(submission.moves),
      JSON.stringify(submission.boosts_used ?? []), hash, seed.offline,
      submission.device_started_ms ?? null, submission.device_ended_ms ?? null,
      submission.monotonic_ms ?? null, outcome.status, outcome.reason ?? null, outcome.score,
      outcome.correct, outcome.attempted, outcome.accuracy_bp, outcome.best_combo, outcome.stars,
      outcome.xp, outcome.new_best,
    ],
  );
  await client.query('UPDATE round_seeds SET used_at = now() WHERE seed = $1', [seed.seed]);
  return result.rows[0]!.id;
}

async function previousBest(client: pg.PoolClient, userId: string): Promise<number> {
  const result = await client.query<{ best: number | null }>(
    `SELECT MAX(server_score) AS best FROM rounds WHERE user_id = $1 AND status = 'verified'`,
    [userId],
  );
  return result.rows[0]!.best ?? 0;
}

async function updateRating(
  client: pg.PoolClient,
  seed: SeedRow,
  rules: PuzzleRules,
  accuracyBp: number,
): Promise<void> {
  const current = await ratingOf(client, seed.user_id, seed.puzzle_type, rules);
  await client.query(
    `INSERT INTO skill_ratings (user_id, puzzle_type, rating_x100, rounds_played)
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (user_id, puzzle_type) DO UPDATE
       SET rating_x100 = EXCLUDED.rating_x100,
           rounds_played = skill_ratings.rounds_played + 1,
           updated_at = now()`,
    [
      seed.user_id,
      seed.puzzle_type,
      updatedRating(rules, current.rating_x100, current.rounds_played, accuracyBp),
    ],
  );
}

async function acceptRound(
  client: pg.PoolClient,
  seed: SeedRow,
  submission: Submission,
  hash: string,
  replay: ReplayResult,
  rules: PuzzleRules,
  config: CountryConfig,
): Promise<RoundOutcome> {
  const best = await previousBest(client, seed.user_id);
  const isBest = replay.score > best;
  const outcome: RoundOutcome = {
    seed: seed.seed,
    status: 'verified',
    score: replay.score,
    correct: replay.correct,
    attempted: replay.attempted,
    accuracy_bp: replay.accuracy_bp,
    best_combo: replay.best_combo,
    stars: starsFor(rules, replay.accuracy_bp, isBest),
    xp: xpFor(config, replay.correct),
    new_best: isBest,
    played_offline: seed.offline,
  };
  const roundId = await storeRound(client, seed, submission, hash, outcome);
  if (replay.attempted > 0) {
    await updateRating(client, seed, rules, replay.accuracy_bp);
    await advanceChallenges(client, {
      userId: seed.user_id,
      config,
      nowMs: Date.now(),
      event: {
        rounds: 1,
        correct: replay.correct,
        bestCombo: replay.best_combo,
        stars: outcome.stars,
        finishedDaily: false,
      },
    });
  }
  if (outcome.xp > 0) {
    await creditInTransaction(client, {
      userId: seed.user_id,
      currency: 'XP',
      amount: outcome.xp,
      reason: 'round',
      refType: 'round',
      refId: roundId,
      policy: toCreditPolicy(config),
    });
  }
  return outcome;
}

async function repeatOutcome(
  client: pg.PoolClient,
  seed: SeedRow,
  hash: string,
): Promise<RoundOutcome> {
  const stored = await client.query<StoredRound>('SELECT * FROM rounds WHERE seed = $1', [
    seed.seed,
  ]);
  const row = stored.rows[0]!;
  return row.payload_hash === hash
    ? outcomeFrom(seed.seed, row)
    : rejected(seed.seed, 'seed_reused', seed.offline);
}

function processRound(
  pool: pg.Pool,
  userId: string,
  submission: Submission,
): Promise<RoundOutcome> {
  return withTransaction(pool, async (client) => {
    const found = await client.query<SeedRow>('SELECT * FROM round_seeds WHERE seed = $1 FOR UPDATE', [
      submission.seed,
    ]);
    const seed = found.rows[0];
    if (!seed || seed.user_id !== userId) return rejected(submission.seed, 'unknown_seed', false);
    const hash = payloadHash(submission);
    if (seed.used_at) return repeatOutcome(client, seed, hash);

    const reject = async (reason: string): Promise<RoundOutcome> => {
      const outcome = rejected(seed.seed, reason, seed.offline);
      await storeRound(client, seed, submission, hash, outcome);
      return outcome;
    };
    const nowMs = Date.now();
    if (seed.expires_at.getTime() < nowMs) return reject('seed_expired');

    const config = await configForUser(client, userId);
    const { rules } = await rulesByVersion(client, seed.rules_version);
    const verdict = verifyRound(submission, {
      seed: seed.seed,
      type: seed.puzzle_type,
      startLevel: seed.start_level,
      offline: seed.offline,
      issuedAtMs: seed.issued_at.getTime(),
      nowMs,
      rules,
      minReactionMs: config.fair_play.min_reaction_ms,
      toleranceMs: config.fair_play.round_tolerance_ms,
      clockToleranceMs: config.offline_clock_tolerance_ms,
    });
    if ('reason' in verdict) return reject(verdict.reason);
    return acceptRound(client, seed, submission, hash, verdict.result, rules, config);
  });
}

/** Handles rounds strictly in order: ratings and bests depend on it. */
export async function submitRounds(
  pool: pg.Pool,
  userId: string,
  submissions: Submission[],
): Promise<RoundOutcome[]> {
  const outcomes: RoundOutcome[] = [];
  for (const submission of submissions) {
    const outcome = await processRound(pool, userId, submission);
    if (outcome.status === 'verified' && !outcome.played_offline) {
      outcome.weekly_rank = await weeklyRankOf(pool, userId, Date.now());
    }
    outcomes.push(outcome);
  }
  return outcomes;
}

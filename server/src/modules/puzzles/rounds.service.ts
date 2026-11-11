import { checkImpossibleScore, checkRoboticTiming } from '../risk/play-checks.js';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';
import { configForUser, toCreditPolicy } from '../config/config.service.js';

export { configForUser };
import { creditInTransaction } from '../ledger/ledger.service.js';
import { latestRules, rulesByVersion, type VersionedRules } from './rules.service.js';
import { PUZZLE_TYPES, type PuzzleRules, type PuzzleType } from './rules.types.js';
import { levelForRating, starsFor, updatedRating, type ReplayResult } from './scoring.js';
import { advanceChallenges, canEarnRp } from './challenges.service.js';
import { boostsSpentOn, continueOf, expireRoundOffers, spendBoosts, type RoundBoost } from '../ads/boosts.js';
import { weeklyRankOf } from './leaderboards.service.js';
import { advanceReferral } from '../referrals/referrals.service.js';
import { verifyRound, type Accepted, type Submission } from './verify.js';

type Db = pg.Pool | pg.PoolClient;

export interface IssuedSeed {
  seed: string;
  puzzle_type: PuzzleType;
  start_level: number;
  generator: number;
  rules_version: number;
  expires_at: string;
  /** Lives rules copied from config when issued (null on older seeds). */
  lives: number | null;
  continue_lives: number | null;
  max_continues: number | null;
}

export interface StartedRound extends IssuedSeed {
  round_ms: number;
  hints: number;
  boosts: RoundBoost[];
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
  /** A continued round ranks and earns RP from its score at Game Over only. */
  continued?: boolean;
  ranked_score?: number;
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

const SEED_COLUMNS =
  'seed, puzzle_type, start_level, generator, rules_version, expires_at, lives, continue_lives, max_continues';

async function issueSeed(
  db: Db,
  input: {
    userId: string;
    type: PuzzleType;
    rules: VersionedRules;
    offline: boolean;
    ttlDays: number;
    config: CountryConfig;
  },
): Promise<IssuedSeed> {
  const { rating_x100 } = await ratingOf(db, input.userId, input.type, input.rules.rules);
  const result = await db.query<IssuedSeed>(
    `INSERT INTO round_seeds
       (seed, user_id, puzzle_type, start_level, generator, rules_version, offline, expires_at,
        lives, continue_lives, max_continues)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(days => $8), $9, $10, $11)
     RETURNING ${SEED_COLUMNS}`,
    [
      randomBytes(8).toString('hex'),
      input.userId,
      input.type,
      levelForRating(input.rules.rules, rating_x100),
      input.rules.generator,
      input.rules.rules_version,
      input.offline,
      input.ttlDays,
      input.config.lives_per_round,
      input.config.continue_lives,
      input.config.max_continues_per_round,
    ],
  );
  return result.rows[0]!;
}

export async function startRound(
  pool: pg.Pool,
  input: { userId: string; generator: number; type?: PuzzleType; boosts?: RoundBoost[]; nowMs?: number },
): Promise<StartedRound> {
  return withTransaction(pool, async (client) => {
    const config = await configForUser(client, input.userId);
    assertGenerator(config, input.generator);
    const enabled = enabledTypes(config);
    if (enabled.length === 0) throw new AuthError('no_puzzle_types', 409);
    if (input.type && !enabled.includes(input.type)) throw new AuthError('puzzle_type_disabled', 409);
    const type = input.type ?? enabled[randomInt(enabled.length)]!;
    const rules = await latestRules(client, input.generator);
    const seed = await issueSeed(client, {
      userId: input.userId,
      type,
      rules,
      offline: false,
      ttlDays: config.offline_seed_ttl_days,
      config,
    });
    const boosts = await spendBoosts(client, {
      userId: input.userId,
      seed: seed.seed,
      types: (input.boosts ?? []).filter((boost) => config.boost_types.includes(boost)),
      nowMs: input.nowMs ?? Date.now(),
    });
    if (boosts.length !== new Set(input.boosts ?? []).size) throw new AuthError('boost_off', 409);
    return {
      ...seed,
      round_ms: roundMsFor(rules.rules, config, boosts),
      hints: boosts.filter((boost) => boost === 'hint').length,
      boosts,
    };
  });
}

function roundMsFor(rules: PuzzleRules, config: CountryConfig, boosts: readonly string[]): number {
  return rules.round.quick_ms + (boosts.includes('plus_seconds') ? config.boost_plus_seconds * 1000 : 0);
}

async function outstandingSeeds(db: Db, userId: string): Promise<IssuedSeed[]> {
  const result = await db.query<IssuedSeed>(
    `SELECT ${SEED_COLUMNS}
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
            config,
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
  lives: number | null;
  continue_lives: number | null;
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
  continues: number;
  ranked_score: number | null;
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
    ...(row.status === 'verified'
      ? { continued: row.continues > 0, ranked_score: row.ranked_score ?? row.server_score }
      : {}),
  };
}

async function storeRound(
  client: pg.PoolClient,
  seed: SeedRow,
  submission: Submission,
  hash: string,
  outcome: RoundOutcome,
  extra: { boosts: readonly string[]; continues: number; gameOverMove: number | null },
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO rounds
       (user_id, seed, puzzle_type, generator, rules_version, start_level, moves, boosts_used,
        payload_hash, played_offline, client_started_ms, client_ended_ms, monotonic_ms, status,
        reject_reason, server_score, correct, attempted, accuracy_bp, best_combo, stars, xp, new_best,
        continues, game_over_move, ranked_score)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,
             $24,$25,$26)
     RETURNING id`,
    [
      seed.user_id, seed.seed, seed.puzzle_type, seed.generator, seed.rules_version,
      seed.start_level, JSON.stringify(submission.moves),
      // What the server spent, never what the app claims: boosted rounds never rank.
      JSON.stringify(extra.boosts), hash, seed.offline,
      submission.device_started_ms ?? null, submission.device_ended_ms ?? null,
      submission.monotonic_ms ?? null, outcome.status, outcome.reason ?? null, outcome.score,
      outcome.correct, outcome.attempted, outcome.accuracy_bp, outcome.best_combo, outcome.stars,
      outcome.xp, outcome.new_best,
      extra.continues, extra.gameOverMove, outcome.ranked_score ?? null,
    ],
  );
  await client.query('UPDATE round_seeds SET used_at = now() WHERE seed = $1', [seed.seed]);
  await expireRoundOffers(client, seed.seed);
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

interface AcceptInput {
  seed: SeedRow;
  submission: Submission;
  hash: string;
  verdict: Accepted;
  rules: PuzzleRules;
  config: CountryConfig;
  boosts: readonly string[];
  nowMs: number;
}

/**
 * Round RP (`rewards.rp_per_round`, off while empty): never for a boosted
 * round (+10 seconds or hint), never for under-18s, and on a continued round
 * only from the moves before Game Over (decisions E2, G24).
 */
async function payRoundRp(client: pg.PoolClient, input: AcceptInput, roundId: string): Promise<void> {
  const { rp_per_round, xp_min_correct } = input.config.rewards;
  if (!rp_per_round || input.boosts.length > 0) return;
  if (input.verdict.rankedCorrect < Math.max(1, xp_min_correct ?? 0)) return;
  if (!(await canEarnRp(client, input.seed.user_id, input.nowMs))) return;
  await creditInTransaction(client, {
    userId: input.seed.user_id,
    currency: 'RP',
    amount: rp_per_round,
    reason: 'round',
    refType: 'round',
    refId: roundId,
    policy: toCreditPolicy(input.config),
  });
}

async function acceptRound(client: pg.PoolClient, input: AcceptInput): Promise<RoundOutcome> {
  const { seed, verdict, rules, config } = input;
  const replay = verdict.result;
  const best = await previousBest(client, seed.user_id);
  const isBest = replay.score > best;
  const continued = verdict.resumeAt !== null;
  const outcome: RoundOutcome = {
    seed: seed.seed,
    status: 'verified',
    score: replay.score,
    correct: replay.correct,
    attempted: replay.attempted,
    accuracy_bp: replay.accuracy_bp,
    best_combo: replay.best_combo,
    stars: starsFor(rules, replay.accuracy_bp, isBest),
    // XP counts every move, including those after a continue.
    xp: xpFor(config, replay.correct),
    new_best: isBest,
    played_offline: seed.offline,
    continued,
    ranked_score: verdict.rankedScore,
  };
  const roundId = await storeRound(client, seed, input.submission, input.hash, outcome, {
    boosts: input.boosts,
    continues: continued ? 1 : 0,
    gameOverMove: verdict.gameOverMove,
  });
  // Fair-play checks (M6): flags for a person to review, before any RP is paid
  // so a new hold or pause applies to this round. They never reject a round.
  if (!seed.offline && replay.attempted > 0) {
    await checkRoboticTiming(client, seed.user_id, config.risk.play);
    await checkImpossibleScore(client, { userId: seed.user_id, score: replay.score, previousBest: best, checks: config.risk.play });
  }
  if (replay.attempted > 0) {
    await updateRating(client, seed, rules, replay.accuracy_bp);
    // Challenges can pay RP, so they see only the moves that may earn RP:
    // none for a boosted round, and only the moves before Game Over on a
    // continued round (Rule 1, decision G24).
    if (input.boosts.length === 0) {
      await advanceChallenges(client, {
        userId: seed.user_id,
        config,
        nowMs: Date.now(),
        event: {
          rounds: 1,
          correct: verdict.rankedCorrect,
          bestCombo: verdict.rankedBestCombo,
          stars: continued ? starsFor(rules, verdict.rankedAccuracyBp, false) : outcome.stars,
          finishedDaily: false,
        },
      });
    }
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
  await payRoundRp(client, input, roundId);
  await advanceReferral(client, seed.user_id, input.nowMs);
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

    const boosts = await boostsSpentOn(client, seed.seed);
    const continued = await continueOf(client, seed.seed);
    const reject = async (reason: string): Promise<RoundOutcome> => {
      const outcome = rejected(seed.seed, reason, seed.offline);
      await storeRound(client, seed, submission, hash, outcome, {
        boosts,
        continues: continued ? 1 : 0,
        gameOverMove: null,
      });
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
      roundMs: roundMsFor(rules, config, boosts),
      lives: {
        lives: seed.lives,
        continueLives: seed.continue_lives ?? 0,
        continued: continued !== null,
      },
      boostsSpent: boosts,
    });
    if ('reason' in verdict) return reject(verdict.reason);
    return acceptRound(client, { seed, submission, hash, verdict, rules, config, boosts, nowMs });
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

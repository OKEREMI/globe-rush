import { enforceLimit } from '../risk/rate-limit.js';
import { configForUser } from '../config/config.service.js';
import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import { authenticatedUserId } from '../auth/auth.routes.js';
import { AuthError } from '../auth/auth.errors.js';
import { PUZZLE_TYPES, type PuzzleType } from './rules.types.js';
import { registerProfileRoutes } from '../profile/profile.routes.js';
import { registerDailyRoutes } from './daily.routes.js';
import { offlineSeeds, startRound, submitRounds } from './rounds.service.js';
import type { Submission } from './verify.js';
import { ROUND_BOOSTS, type RoundBoost } from '../ads/boosts.js';

export interface RoundRouteDeps {
  pool: pg.Pool;
  redis: Redis;
  jwtSecret: Uint8Array;
  phoneEncryptionKey: Buffer;
  /** Seconds a leaderboard response may be reused. */
  boardCacheSeconds?: number;
}

const MAX_BATCH = 20;
const MAX_MOVES = 200;

export const moveSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['shown_ms', 'answered_ms'],
  properties: {
    shown_ms: { type: 'integer', minimum: 0 },
    answered_ms: { type: 'integer', minimum: 0 },
    choice: { type: 'integer' },
    placed: { type: 'array', maxItems: 6, items: { type: 'integer' } },
    pieces: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['option', 'rotations'],
        properties: { option: { type: 'integer' }, rotations: { type: 'integer' } },
      },
    },
  },
} as const;

/** Quick Round moves may carry `hinted`; the Daily Puzzle's may not (decision G25). */
const quickMoveSchema = {
  ...moveSchema,
  properties: { ...moveSchema.properties, hinted: { type: 'boolean' } },
} as const;

const submissionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['seed', 'moves'],
  properties: {
    seed: { type: 'string', pattern: '^[0-9a-f]{16}$' },
    moves: { type: 'array', maxItems: MAX_MOVES, items: quickMoveSchema },
    boosts_used: { type: 'array', maxItems: 5, items: { type: 'string' } },
    device_started_ms: { type: 'integer', minimum: 0 },
    device_ended_ms: { type: 'integer', minimum: 0 },
    monotonic_ms: { type: 'integer', minimum: 0 },
  },
} as const;

function parseGenerator(raw: string | undefined): number {
  const generator = Number(raw);
  if (!Number.isInteger(generator) || generator < 1) {
    throw new AuthError('invalid_generator', 400);
  }
  return generator;
}

export function registerRoundRoutes(app: FastifyInstance, deps: RoundRouteDeps): void {
  const { pool, jwtSecret } = deps;
  registerDailyRoutes(app, deps);
  registerProfileRoutes(app, deps, deps.phoneEncryptionKey);

  app.post<{ Body: { generator: number; puzzle_type?: PuzzleType; use_boosts?: RoundBoost[] } }>(
    '/v1/rounds/start',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['generator'],
          properties: {
            generator: { type: 'integer', minimum: 1 },
            puzzle_type: { type: 'string', enum: PUZZLE_TYPES },
            use_boosts: {
              type: 'array',
              maxItems: ROUND_BOOSTS.length,
              uniqueItems: true,
              items: { type: 'string', enum: ROUND_BOOSTS },
            },
          },
        },
      },
    },
    async (request) => {
      const userId = await authenticatedUserId(request, jwtSecret);
      const limits = (await configForUser(pool, userId)).rate_limits;
      await enforceLimit(request, { name: 'round-start', subject: userId, max: limits.round_starts_per_minute, windowSeconds: 60 });
      return startRound(pool, {
        userId,
        generator: request.body.generator,
        type: request.body.puzzle_type,
        boosts: request.body.use_boosts,
      });
    },
  );

  app.get<{ Querystring: { generator?: string } }>(
    '/v1/rounds/offline-seeds',
    async (request) =>
      offlineSeeds(pool, {
        userId: await authenticatedUserId(request, jwtSecret),
        generator: parseGenerator(request.query.generator),
      }),
  );

  app.post<{ Body: { rounds: Submission[] } }>(
    '/v1/rounds/submit',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['rounds'],
          properties: {
            rounds: { type: 'array', minItems: 1, maxItems: MAX_BATCH, items: submissionSchema },
          },
        },
      },
    },
    async (request) => {
      const userId = await authenticatedUserId(request, jwtSecret);
      // A round lasts 60 seconds, so a few submits a minute is plenty (a sync batch counts once).
      const limits = (await configForUser(pool, userId)).rate_limits;
      await enforceLimit(request, { name: 'round-submit', subject: userId, max: limits.round_submits_per_minute, windowSeconds: 60 });
      return { results: await submitRounds(pool, userId, request.body.rounds) };
    },
  );
}

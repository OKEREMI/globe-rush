import { enforceLimit } from '../risk/rate-limit.js';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { authenticatedUserId } from '../auth/auth.routes.js';
import { actorOf } from '../staff/staff.service.js';
import type { StaffGuard } from '../staff/staff.routes.js';
import { challengesForUser } from './challenges.service.js';
import {
  getToday,
  replaceDailyPuzzle,
  startDaily,
  submitDaily,
  upcomingPuzzles,
  type DailySubmission,
} from './daily.service.js';
import { dailyBoard, weeklyBoard, type Region } from './leaderboards.service.js';
import { configForUser } from './rounds.service.js';
import { moveSchema, type RoundRouteDeps } from './rounds.routes.js';


export function registerDailyRoutes(app: FastifyInstance, deps: RoundRouteDeps): void {
  const { pool, redis, jwtSecret } = deps;

  app.get('/v1/daily/today', async (request) =>
    getToday(pool, { userId: await authenticatedUserId(request, jwtSecret), nowMs: Date.now() }),
  );

  app.post<{ Body: { generator: number } }>(
    '/v1/daily/start',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['generator'],
          properties: { generator: { type: 'integer', minimum: 1 } },
        },
      },
    },
    async (request) => {
      const userId = await authenticatedUserId(request, jwtSecret);
      const limits = (await configForUser(pool, userId)).rate_limits;
      await enforceLimit(request, { name: 'daily-start', subject: userId, max: limits.daily_starts_per_minute, windowSeconds: 60 });
      return startDaily(pool, { userId, generator: request.body.generator, nowMs: Date.now() });
    },
  );

  app.post<{ Body: DailySubmission }>(
    '/v1/daily/submit',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['date', 'moves'],
          properties: {
            date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
            moves: { type: 'array', maxItems: 30, items: moveSchema },
            boosts_used: { type: 'array', maxItems: 5, items: { type: 'string' } },
          },
        },
      },
    },
    async (request) =>
      submitDaily(pool, {
        userId: await authenticatedUserId(request, jwtSecret),
        submission: request.body,
        nowMs: Date.now(),
      }),
  );

  app.get<{ Params: { board: string }; Querystring: { region?: string } }>(
    '/v1/leaderboards/:board',
    {
      schema: {
        params: {
          type: 'object',
          required: ['board'],
          properties: { board: { type: 'string', enum: ['daily', 'weekly'] } },
        },
        querystring: {
          type: 'object',
          properties: { region: { type: 'string', enum: ['country', 'global'] } },
        },
      },
    },
    async (request) => {
      const query = {
        userId: await authenticatedUserId(request, jwtSecret),
        region: (request.query.region ?? 'country') as Region,
        nowMs: Date.now(),
        cacheSeconds: deps.boardCacheSeconds,
      };
      return request.params.board === 'daily'
        ? dailyBoard(pool, redis, query)
        : weeklyBoard(pool, redis, query);
    },
  );

  app.get('/v1/challenges/today', async (request) => {
    const userId = await authenticatedUserId(request, jwtSecret);
    return challengesForUser(pool, {
      userId,
      config: await configForUser(pool, userId),
      nowMs: Date.now(),
    });
  });
}

export function registerDailyAdminRoutes(
  app: FastifyInstance,
  pool: pg.Pool,
  guard: StaffGuard,
): void {
  app.get('/admin/daily-puzzles', { preHandler: guard('viewer') }, () => upcomingPuzzles(pool, Date.now()));

  app.post<{ Params: { date: string } }>(
    '/admin/daily-puzzles/:date/replace',
    {
      preHandler: guard('admin'),
      schema: {
        params: {
          type: 'object',
          required: ['date'],
          properties: { date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' } },
        },
      },
    },
    (request) =>
      replaceDailyPuzzle(pool, {
        date: request.params.date,
        actor: actorOf(request.staff!),
        nowMs: Date.now(),
      }),
  );
}

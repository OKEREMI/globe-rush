import { listSchema } from '../staff/listing.js';
import { adminPoolsPaged, POOL_SORTABLE, type PoolListQuery } from './prizes.service.js';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { authenticatedUserId } from '../auth/auth.routes.js';
import { actorOf } from '../staff/staff.service.js';
import type { StaffGuard } from '../staff/staff.routes.js';
import {
  adminPools,
  createPool,
  livePools,
  poolDetails,
  previewPool,
  setPoolStatus,
  settlePool,
  type NewPool,
} from './prizes.service.js';

export interface PrizeRouteDeps {
  pool: pg.Pool;
  jwtSecret: Uint8Array;
  guard?: StaffGuard;
  now?: () => number;
}

const uuidParams = { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } as const;

/** Prize wins and payout results since a time, for Home (decision G31: no push). */
async function noticesFor(pool: pg.Pool, userId: string, since: string) {
  const result = await pool.query(
    `SELECT 'prize' AS kind, a.created_at AS at, p.title AS title, a.rank, a.rp_amount AS rp, NULL AS status
     FROM prize_awards a JOIN prize_pools p ON p.id = a.pool_id
     WHERE a.user_id = $1 AND a.created_at > $2
     UNION ALL
     SELECT 'withdrawal', w.updated_at, w.method, NULL, w.amount_rp, w.status
     FROM withdrawals w WHERE w.user_id = $1 AND w.status IN ('paid', 'failed', 'rejected') AND w.updated_at > $2
     ORDER BY at DESC LIMIT 20`,
    [userId, since],
  );
  return { notices: result.rows };
}

export function registerPrizeRoutes(app: FastifyInstance, deps: PrizeRouteDeps): void {
  const { pool, jwtSecret } = deps;
  const now = deps.now ?? Date.now;

  app.get('/v1/prizes/live', async (request) =>
    livePools(pool, { userId: await authenticatedUserId(request, jwtSecret), nowMs: now() }),
  );

  app.get<{ Params: { id: string } }>('/v1/prizes/:id', { schema: { params: uuidParams } }, async (request) =>
    poolDetails(pool, { userId: await authenticatedUserId(request, jwtSecret), poolId: request.params.id, nowMs: now() }),
  );

  app.get<{ Querystring: { since: string } }>(
    '/v1/notices',
    {
      schema: {
        querystring: {
          type: 'object',
          required: ['since'],
          properties: { since: { type: 'string', format: 'date-time' } },
        },
      },
    },
    async (request) => noticesFor(pool, await authenticatedUserId(request, jwtSecret), request.query.since),
  );

  const guard = deps.guard;
  if (!guard) return;

  app.get<{ Querystring: PoolListQuery }>(
    '/admin/prize-pools',
    {
      preHandler: guard('viewer'),
      schema: {
        querystring: listSchema(POOL_SORTABLE, {
          status: { type: 'string', enum: ['draft', 'live', 'settling', 'settled', 'cancelled'] },
          mode: { type: 'string', enum: ['daily', 'quick'] },
        }),
      },
    },
    (request) => adminPoolsPaged(pool, request.query),
  );

  app.post<{ Body: NewPool }>(
    '/admin/prize-pools',
    {
      preHandler: guard('admin'),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: [
            'sponsor_id', 'country', 'mode', 'title', 'rules', 'period_start', 'period_end', 'total_rp',
            'winners_count', 'payout_split',
          ],
          properties: {
            sponsor_id: { type: 'string', format: 'uuid' },
            country: { type: 'string', pattern: '^[A-Z]{2}$' },
            mode: { type: 'string', enum: ['daily', 'quick'] },
            quick_method: { type: 'string', enum: ['best_round', 'weekly_total'] },
            title: { type: 'string', minLength: 3, maxLength: 80 },
            rules: { type: 'string', minLength: 10, maxLength: 2000 },
            period_start: { type: 'string', format: 'date-time' },
            period_end: { type: 'string', format: 'date-time' },
            total_rp: { type: 'integer', minimum: 1 },
            winners_count: { type: 'integer', minimum: 1, maximum: 1000 },
            payout_split: { type: 'array', minItems: 1, maxItems: 1000, items: { type: 'integer', minimum: 1 } },
          },
        },
      },
    },
    async (request, reply) => reply.code(201).send(await createPool(pool, request.body, request.staff!)),
  );

  app.post<{ Params: { id: string }; Body: { status: 'live' | 'cancelled' } }>(
    '/admin/prize-pools/:id/status',
    {
      preHandler: guard('admin'),
      schema: {
        params: uuidParams,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['status'],
          properties: { status: { type: 'string', enum: ['live', 'cancelled'] } },
        },
      },
    },
    (request) => setPoolStatus(pool, request.params.id, request.body.status, request.staff!),
  );

  app.get<{ Params: { id: string } }>(
    '/admin/prize-pools/:id/preview',
    { preHandler: guard('viewer'), schema: { params: uuidParams } },
    (request) => previewPool(pool, request.params.id),
  );

  app.post<{ Params: { id: string } }>(
    '/admin/prize-pools/:id/settle',
    { preHandler: guard('admin'), schema: { params: uuidParams } },
    (request) => settlePool(pool, request.params.id, { nowMs: now(), actor: actorOf(request.staff!) }),
  );
}

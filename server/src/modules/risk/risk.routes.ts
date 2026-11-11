import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { listSchema, orderBy, paging, Where, type ListQuery } from '../staff/listing.js';
import type { StaffGuard } from '../staff/staff.routes.js';
import { clearPlayer, dropWithheld, riskDetails } from './risk.service.js';

// The console's risk review (M6 step 5). Reviewers clear players after
// checking; only an admin can drop withheld RP. Every decision is audited.

export const RISK_SORTABLE = ['score', 'withheld', 'flagged'] as const;

export interface RiskListQuery extends ListQuery {
  state?: 'hold' | 'pause' | 'ok';
  signal?: string;
}

/** Players with a risk score or withheld RP, highest score first. */
export async function riskQueue(pool: pg.Pool, query: RiskListQuery) {
  const where = new Where();
  where.add(`(u.risk_score > 0 OR EXISTS (SELECT 1 FROM withheld_credits w WHERE w.user_id = u.id AND w.status = 'pending'))`);
  if (query.state) where.add(`u.risk_state = ${where.param(query.state)}`);
  if (query.signal) where.add(`EXISTS (SELECT 1 FROM risk_flags f WHERE f.user_id = u.id AND f.resolved_at IS NULL AND f.signal = ${where.param(query.signal)})`);
  const q = query.q?.trim();
  if (q && /^[0-9a-f]{8}/i.test(q)) where.add(`u.id::text LIKE ${where.param(`${q.toLowerCase().slice(0, 36)}%`)}`);
  where.dateRange('u.risk_updated_at', query);
  const { page, pageSize, offset } = paging(query);
  const total = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM users u ${where.sql()}`, where.params);
  const rows = await pool.query(
    `SELECT * FROM (
       SELECT u.id, COALESCE(u.display_name, 'Player ' || (1000 + abs(hashtext(u.id::text)) % 9000)) AS name,
              u.risk_score, u.risk_state, u.risk_updated_at, u.wallet_frozen_at IS NOT NULL AS frozen,
              (SELECT array_agg(DISTINCT f.signal) FROM risk_flags f WHERE f.user_id = u.id AND f.resolved_at IS NULL) AS signals,
              (SELECT count(*)::int FROM risk_flags f WHERE f.user_id = u.id AND f.resolved_at IS NULL) AS open_flags,
              (SELECT MAX(f.created_at) FROM risk_flags f WHERE f.user_id = u.id) AS last_flagged,
              (SELECT COALESCE(SUM(w.amount), 0)::int FROM withheld_credits w WHERE w.user_id = u.id AND w.status = 'pending') AS withheld_rp
       FROM users u ${where.sql()}
     ) u ${orderBy(query, { score: 'u.risk_score', withheld: 'u.withheld_rp', flagged: 'u.last_flagged' }, { sort: 'score', dir: 'desc' }, 'u.id')}
     LIMIT ${pageSize} OFFSET ${offset}`,
    where.params,
  );
  return { rows: rows.rows, total: total.rows[0]!.n, page, page_size: pageSize };
}

const uuidParams = { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } as const;
const reasonBody = {
  type: 'object',
  additionalProperties: false,
  required: ['reason'],
  properties: { reason: { type: 'string', minLength: 5, maxLength: 500 } },
} as const;

export function registerRiskRoutes(app: FastifyInstance, deps: { pool: pg.Pool; guard: StaffGuard }): void {
  const { pool, guard } = deps;

  app.get<{ Querystring: RiskListQuery }>(
    '/admin/risk',
    {
      preHandler: guard('viewer'),
      schema: {
        querystring: listSchema(RISK_SORTABLE, {
          state: { type: 'string', enum: ['hold', 'pause', 'ok'] },
          signal: { type: 'string', pattern: '^[a-z_]{2,40}$' },
        }),
      },
    },
    (request) => riskQueue(pool, request.query),
  );

  app.get<{ Params: { id: string } }>('/admin/users/:id/risk', { preHandler: guard('viewer'), schema: { params: uuidParams } }, (request) =>
    riskDetails(pool, request.params.id),
  );

  app.post<{ Params: { id: string }; Body: { reason: string } }>(
    '/admin/users/:id/risk/clear',
    { preHandler: guard('reviewer'), schema: { params: uuidParams, body: reasonBody } },
    (request) => clearPlayer(pool, { userId: request.params.id, reviewer: request.staff!, reason: request.body.reason }),
  );

  app.post<{ Params: { id: string }; Body: { reason: string } }>(
    '/admin/users/:id/risk/drop-withheld',
    { preHandler: guard('admin'), schema: { params: uuidParams, body: reasonBody } },
    (request) => dropWithheld(pool, { userId: request.params.id, reviewer: request.staff!, reason: request.body.reason }),
  );
}

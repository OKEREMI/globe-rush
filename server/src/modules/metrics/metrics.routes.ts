import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { StaffGuard } from '../staff/staff.routes.js';
import { dailyMetrics } from './metrics.service.js';

// The console's Metrics page (M7b step 6). Read-only, for any staff role.

export function registerMetricsRoutes(app: FastifyInstance, deps: { pool: pg.Pool; guard: StaffGuard; now?: () => number }): void {
  const now = deps.now ?? Date.now;
  app.get<{ Querystring: { country?: string; from?: string; to?: string } }>(
    '/admin/metrics',
    {
      preHandler: deps.guard('viewer'),
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            country: { type: 'string', pattern: '^[A-Z]{2}$' },
            from: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
            to: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
          },
        },
      },
    },
    (request) => dailyMetrics(deps.pool, request.query.country ?? 'NG', now(), request.query),
  );
}

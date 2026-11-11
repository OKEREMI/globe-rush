import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { authenticatedUserId } from '../auth/auth.routes.js';
import { claimReferral, referralSummary } from './referrals.service.js';

export interface ReferralRouteDeps {
  pool: pg.Pool;
  jwtSecret: Uint8Array;
  now?: () => number;
}

export function registerReferralRoutes(app: FastifyInstance, deps: ReferralRouteDeps): void {
  const { pool, jwtSecret } = deps;
  const now = deps.now ?? Date.now;

  app.get('/v1/referrals', async (request) =>
    referralSummary(pool, { userId: await authenticatedUserId(request, jwtSecret), nowMs: now() }),
  );

  app.post<{ Body: { code: string; source: 'link' | 'code' } }>(
    '/v1/referrals/claim',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['code', 'source'],
          properties: {
            code: { type: 'string', pattern: '^[A-Za-z0-9]{4,12}$' },
            source: { type: 'string', enum: ['link', 'code'] },
          },
        },
      },
    },
    async (request) =>
      claimReferral(pool, {
        userId: await authenticatedUserId(request, jwtSecret),
        code: request.body.code,
        source: request.body.source,
        nowMs: now(),
      }),
  );
}

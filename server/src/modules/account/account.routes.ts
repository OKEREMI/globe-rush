import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { authenticatedUserId } from '../auth/auth.routes.js';
import { deleteAccount, deletionSummary } from './account.service.js';

export interface AccountRouteDeps {
  pool: pg.Pool;
  jwtSecret: Uint8Array;
}

export function registerAccountRoutes(app: FastifyInstance, deps: AccountRouteDeps): void {
  const { pool, jwtSecret } = deps;

  app.get('/v1/account/deletion', async (request) =>
    deletionSummary(pool, await authenticatedUserId(request, jwtSecret)),
  );

  app.delete<{ Body: { confirm: 'DELETE'; acknowledge_forfeit: boolean } }>(
    '/v1/account',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['confirm', 'acknowledge_forfeit'],
          properties: {
            confirm: { type: 'string', const: 'DELETE' },
            acknowledge_forfeit: { type: 'boolean' },
          },
        },
      },
    },
    async (request) =>
      deleteAccount(pool, {
        userId: await authenticatedUserId(request, jwtSecret),
        acknowledgeForfeit: request.body.acknowledge_forfeit,
      }),
  );
}

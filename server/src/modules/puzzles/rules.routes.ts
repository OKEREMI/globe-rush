import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { adminGuard } from '../config/config.routes.js';
import {
  InvalidRulesError,
  SUPPORTED_GENERATOR,
  latestRules,
  publishRules,
} from './rules.service.js';
import type { PuzzleRules } from './rules.types.js';

// Real staff accounts arrive in M5; until then there is one shared token.
const BOOTSTRAP_ACTOR = 'bootstrap-admin';

export function registerPuzzleRulesRoutes(
  app: FastifyInstance,
  pool: pg.Pool,
  token: string,
): void {
  const preHandler = adminGuard(token);

  app.get('/admin/puzzle-rules', { preHandler }, () => latestRules(pool, SUPPORTED_GENERATOR));

  app.post<{ Body: PuzzleRules }>(
    '/admin/puzzle-rules',
    { preHandler, schema: { body: { type: 'object', required: ['generator', 'levels', 'scoring'] } } },
    async (request, reply) => {
      try {
        const published = await publishRules(pool, {
          rules: request.body,
          actor: BOOTSTRAP_ACTOR,
        });
        return await reply.code(201).send(published);
      } catch (error) {
        if (error instanceof InvalidRulesError) {
          return reply.code(400).send({ error: 'invalid_rules', message: error.message });
        }
        throw error;
      }
    },
  );
}

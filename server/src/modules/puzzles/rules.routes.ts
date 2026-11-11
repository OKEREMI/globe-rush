import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { actorOf } from '../staff/staff.service.js';
import type { StaffGuard } from '../staff/staff.routes.js';
import {
  InvalidRulesError,
  SUPPORTED_GENERATOR,
  latestRules,
  publishRules,
} from './rules.service.js';
import type { PuzzleRules } from './rules.types.js';

export function registerPuzzleRulesRoutes(
  app: FastifyInstance,
  pool: pg.Pool,
  guard: StaffGuard,
): void {

  app.get('/admin/puzzle-rules', { preHandler: guard('viewer') }, () => latestRules(pool, SUPPORTED_GENERATOR));

  app.post<{ Body: PuzzleRules }>(
    '/admin/puzzle-rules',
    { preHandler: guard('admin'), schema: { body: { type: 'object', required: ['generator', 'levels', 'scoring'] } } },
    async (request, reply) => {
      try {
        const published = await publishRules(pool, {
          rules: request.body,
          actor: actorOf(request.staff!),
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

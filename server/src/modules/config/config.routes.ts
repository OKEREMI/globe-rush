import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { SUPPORTED_GENERATOR, latestRules } from '../puzzles/rules.service.js';
import { countryConfigSchema, type CountryConfig } from './config.schema.js';
import { actorOf } from '../staff/staff.service.js';
import type { StaffGuard } from '../staff/staff.routes.js';
import {
  InvalidConfigError,
  getLiveConfig,
  publishConfig,
  toPublicConfig,
} from './config.service.js';

export interface ConfigRouteDeps {
  pool: pg.Pool;
  /** Admin endpoints exist only with staff logins (decision T13). */
  guard?: StaffGuard;
}

const countryParams = {
  type: 'object',
  required: ['country'],
  properties: { country: { type: 'string', pattern: '^[A-Z]{2}$' } },
} as const;

function registerPublicRoute(app: FastifyInstance, pool: pg.Pool): void {
  app.get<{ Querystring: { country?: string } }>(
    '/v1/config',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: { country: { type: 'string', pattern: '^[A-Z]{2}$' } },
        },
      },
    },
    async (request, reply) => {
      const live = await getLiveConfig(pool, request.query.country ?? 'NG');
      if (!live) {
        return reply.code(404).send({ error: 'country_not_found' });
      }
      const rules = await latestRules(pool, SUPPORTED_GENERATOR);
      const etag = `"${live.country}-${live.version}-r${rules.rules_version}"`;
      reply.header('ETag', etag);
      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).send();
      }
      return {
        version: live.version,
        config: toPublicConfig(live.config),
        puzzle_rules: rules,
      };
    },
  );
}

function registerAdminRoutes(app: FastifyInstance, pool: pg.Pool, guard: StaffGuard): void {
  app.get<{ Params: { country: string } }>(
    '/admin/config/:country',
    { preHandler: guard('viewer'), schema: { params: countryParams } },
    async (request, reply) => {
      const live = await getLiveConfig(pool, request.params.country);
      return live ?? reply.code(404).send({ error: 'country_not_found' });
    },
  );

  app.post<{ Params: { country: string }; Body: CountryConfig }>(
    '/admin/config/:country',
    { preHandler: guard('admin'), schema: { params: countryParams, body: countryConfigSchema } },
    async (request, reply) => {
      try {
        const published = await publishConfig(pool, {
          country: request.params.country,
          config: request.body,
          actor: actorOf(request.staff!),
        });
        return reply.code(201).send(published);
      } catch (error) {
        if (error instanceof InvalidConfigError) {
          return reply.code(400).send({ error: 'invalid_config', message: error.message });
        }
        throw error;
      }
    },
  );
}

export function registerConfigRoutes(app: FastifyInstance, deps: ConfigRouteDeps): void {
  registerPublicRoute(app, deps.pool);
  if (deps.guard) {
    registerAdminRoutes(app, deps.pool, deps.guard);
  }
}

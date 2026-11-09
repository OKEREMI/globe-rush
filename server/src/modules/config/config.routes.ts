import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { SUPPORTED_GENERATOR, latestRules } from '../puzzles/rules.service.js';
import { countryConfigSchema, type CountryConfig } from './config.schema.js';
import {
  InvalidConfigError,
  getLiveConfig,
  publishConfig,
  toPublicConfig,
} from './config.service.js';

export interface ConfigRouteDeps {
  pool: pg.Pool;
  /** Admin endpoints exist only when this is set. */
  adminToken?: string;
}

// Real staff accounts arrive in M5; until then there is one shared token.
const BOOTSTRAP_ACTOR = 'bootstrap-admin';

const countryParams = {
  type: 'object',
  required: ['country'],
  properties: { country: { type: 'string', pattern: '^[A-Z]{2}$' } },
} as const;

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function isAuthorized(header: string | undefined, token: string): boolean {
  return timingSafeEqual(sha256(header ?? ''), sha256(`Bearer ${token}`));
}

export function adminGuard(token: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!isAuthorized(request.headers.authorization, token)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  };
}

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

function registerAdminRoutes(app: FastifyInstance, pool: pg.Pool, token: string): void {
  const requireAdmin = adminGuard(token);

  app.get<{ Params: { country: string } }>(
    '/admin/config/:country',
    { preHandler: requireAdmin, schema: { params: countryParams } },
    async (request, reply) => {
      const live = await getLiveConfig(pool, request.params.country);
      return live ?? reply.code(404).send({ error: 'country_not_found' });
    },
  );

  app.post<{ Params: { country: string }; Body: CountryConfig }>(
    '/admin/config/:country',
    { preHandler: requireAdmin, schema: { params: countryParams, body: countryConfigSchema } },
    async (request, reply) => {
      try {
        const published = await publishConfig(pool, {
          country: request.params.country,
          config: request.body,
          actor: BOOTSTRAP_ACTOR,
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
  if (deps.adminToken) {
    registerAdminRoutes(app, deps.pool, deps.adminToken);
  }
}

import Fastify, { type FastifyInstance } from 'fastify';
import { registerAdsRoutes, type AdsRouteDeps } from './modules/ads/ads.routes.js';
import { AuthError } from './modules/auth/auth.errors.js';
import { registerSponsorRoutes, type SponsorRouteDeps } from './modules/sponsors/sponsors.routes.js';
import { registerAuthRoutes, type AuthRouteDeps } from './modules/auth/auth.routes.js';
import { registerConfigRoutes, type ConfigRouteDeps } from './modules/config/config.routes.js';
import { registerHealthRoutes, type HealthChecks } from './modules/health/health.routes.js';
import { registerDailyAdminRoutes } from './modules/puzzles/daily.routes.js';
import { registerPuzzleRulesRoutes } from './modules/puzzles/rules.routes.js';
import { registerRoundRoutes, type RoundRouteDeps } from './modules/puzzles/rounds.routes.js';

export interface AppOptions {
  checks: HealthChecks;
  healthTimeoutMs?: number;
  logger?: boolean;
  config?: ConfigRouteDeps;
  auth?: AuthRouteDeps;
  rounds?: RoundRouteDeps;
  ads?: AdsRouteDeps;
  sponsors?: SponsorRouteDeps;
}

export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
    // Reject bad input instead of quietly coercing it or dropping fields.
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, allowUnionTypes: true } },
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AuthError) {
      return reply
        .code(error.statusCode)
        .send({ error: error.code, retry_after: error.retryAfterSeconds });
    }
    return reply.send(error);
  });
  registerHealthRoutes(app, options.checks, options.healthTimeoutMs);
  if (options.config) {
    registerConfigRoutes(app, options.config);
    if (options.config.adminToken) {
      registerPuzzleRulesRoutes(app, options.config.pool, options.config.adminToken);
      registerDailyAdminRoutes(app, options.config.pool, options.config.adminToken);
    }
  }
  if (options.rounds) {
    registerRoundRoutes(app, options.rounds);
  }
  if (options.auth) {
    registerAuthRoutes(app, options.auth);
  }
  if (options.ads) {
    registerAdsRoutes(app, options.ads);
  }
  if (options.sponsors) {
    registerSponsorRoutes(app, options.sponsors);
  }
  return app;
}

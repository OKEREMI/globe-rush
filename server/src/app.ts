import Fastify, { type FastifyInstance } from 'fastify';
import { registerConfigRoutes, type ConfigRouteDeps } from './modules/config/config.routes.js';
import { registerHealthRoutes, type HealthChecks } from './modules/health/health.routes.js';

export interface AppOptions {
  checks: HealthChecks;
  healthTimeoutMs?: number;
  logger?: boolean;
  config?: ConfigRouteDeps;
}

export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
    // Reject bad input instead of quietly coercing it or dropping fields.
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, allowUnionTypes: true } },
  });
  registerHealthRoutes(app, options.checks, options.healthTimeoutMs);
  if (options.config) {
    registerConfigRoutes(app, options.config);
  }
  return app;
}

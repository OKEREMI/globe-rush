import Fastify, { type FastifyInstance } from 'fastify';
import { registerHealthRoutes, type HealthChecks } from './modules/health/health.routes.js';

export interface AppOptions {
  checks: HealthChecks;
  healthTimeoutMs?: number;
  logger?: boolean;
}

export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });
  registerHealthRoutes(app, options.checks, options.healthTimeoutMs);
  return app;
}

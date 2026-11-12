import { registerRiskRoutes } from './modules/risk/risk.routes.js';
import { registerMetricsRoutes } from './modules/metrics/metrics.routes.js';
import { registerLoginCodeRoutes } from './modules/staff/login-codes.js';
import type { RateLimiter } from './modules/risk/rate-limit.js';
import { registerExportRoutes } from './modules/staff/exports.routes.js';
import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import { registerAdsRoutes, type AdsRouteDeps } from './modules/ads/ads.routes.js';
import { AuthError } from './modules/auth/auth.errors.js';
import { registerAdminUi, registerStaffRoutes, staffGuard, type AdminDeps } from './modules/staff/staff.routes.js';
import { StaffAuthError } from './modules/staff/staff.service.js';
import { registerSponsorRoutes, type SponsorRouteDeps } from './modules/sponsors/sponsors.routes.js';
import { registerPayoutRoutes, type PayoutRouteDeps } from './modules/payouts/payouts.routes.js';
import { registerPrizeRoutes, type PrizeRouteDeps } from './modules/prizes/prizes.routes.js';
import { registerReferralRoutes, type ReferralRouteDeps } from './modules/referrals/referrals.routes.js';
import { registerAccountRoutes, type AccountRouteDeps } from './modules/account/account.routes.js';
import { registerStaffToolRoutes } from './modules/staff/users.routes.js';
import { registerAuthRoutes, type AuthRouteDeps } from './modules/auth/auth.routes.js';
import { registerConfigRoutes, type ConfigRouteDeps } from './modules/config/config.routes.js';
import { registerHealthRoutes, type HealthChecks } from './modules/health/health.routes.js';
import { registerDailyAdminRoutes } from './modules/puzzles/daily.routes.js';
import { registerPuzzleRulesRoutes } from './modules/puzzles/rules.routes.js';
import { registerRoundRoutes, type RoundRouteDeps } from './modules/puzzles/rounds.routes.js';

declare module 'fastify' {
  interface FastifyInstance {
    sessionPool: pg.Pool | null;
  }
}

export interface AppOptions {
  checks: HealthChecks;
  healthTimeoutMs?: number;
  logger?: boolean;
  /** Rate limits (M6); without one, nothing is limited (most tests). */
  limiter?: RateLimiter;
  /**
   * Checks every player request against its session (decision S19). The real
   * server always passes its pool; tests that sign their own tokens leave it out.
   */
  sessionPool?: pg.Pool;
  /** Which proxies may tell us the player's address (default: only this machine). */
  trustProxy?: boolean | string | string[];
  config?: ConfigRouteDeps;
  auth?: AuthRouteDeps;
  rounds?: RoundRouteDeps;
  ads?: AdsRouteDeps;
  sponsors?: SponsorRouteDeps;
  payouts?: Omit<PayoutRouteDeps, 'guard'>;
  prizes?: Omit<PrizeRouteDeps, 'guard'>;
  referrals?: ReferralRouteDeps;
  account?: AccountRouteDeps;
  /** Staff logins and every admin endpoint (decision T13). */
  admin?: AdminDeps;
}

interface ValidationIssue {
  keyword: string;
  instancePath?: string;
  params?: { missingProperty?: string; limit?: number };
}

export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? false,
    // The player's address comes from X-Forwarded-For only when the request
    // arrives through a proxy on this machine (the tunnel, or a host's proxy).
    trustProxy: options.trustProxy ?? 'loopback',
    // Reject bad input instead of quietly coercing it or dropping fields.
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, allowUnionTypes: true } },
  });
  app.decorate('limiter', options.limiter ?? null);
  app.decorate('sessionPool', options.sessionPool ?? null);
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof StaffAuthError) {
      return reply.code(error.statusCode).send({ error: error.code });
    }
    if (error instanceof AuthError) {
      if (error.retryAfterSeconds) void reply.header('retry-after', String(error.retryAfterSeconds));
      return reply
        .code(error.statusCode)
        .send({ error: error.code, retry_after: error.retryAfterSeconds });
    }
    const validation = (error as { validation?: ValidationIssue[]; validationContext?: string }).validation;
    if (validation?.length) {
      // Form errors as field + rule, so the console can say them in plain words.
      const issue = validation[0]!;
      const field = (issue.instancePath || '').replace(/^\//, '').split('/')[0] || issue.params?.missingProperty || '';
      return reply.code(400).send({
        error: 'invalid_input',
        field: issue.params?.missingProperty ?? field,
        rule: issue.keyword,
        limit: issue.params?.limit ?? null,
      });
    }
    return reply.send(error);
  });
  registerHealthRoutes(app, options.checks, options.healthTimeoutMs);
  const guard = options.admin ? staffGuard(options.admin) : undefined;
  if (options.admin && guard) {
    registerStaffRoutes(app, options.admin, guard);
    registerPuzzleRulesRoutes(app, options.admin.pool, guard);
    registerDailyAdminRoutes(app, options.admin.pool, guard);
    registerMetricsRoutes(app, { pool: options.admin.pool, guard, now: options.admin.now });
    if (options.admin.loginCodes) {
      registerLoginCodeRoutes(app, { pool: options.admin.pool, guard, book: options.admin.loginCodes, now: options.admin.now });
    }
    if (options.admin.uiDir) registerAdminUi(app, options.admin.uiDir);
    if (options.admin.phoneHashKey) {
      registerStaffToolRoutes(app, { pool: options.admin.pool, phoneHashKey: options.admin.phoneHashKey, guard });
      registerExportRoutes(app, { pool: options.admin.pool, phoneHashKey: options.admin.phoneHashKey, guard, now: options.admin.now });
      registerRiskRoutes(app, { pool: options.admin.pool, guard });
    }
  }
  if (options.config) {
    registerConfigRoutes(app, { ...options.config, guard });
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
    registerSponsorRoutes(app, { ...options.sponsors, guard });
  }
  if (options.payouts) {
    registerPayoutRoutes(app, { ...options.payouts, guard });
  }
  if (options.prizes) {
    registerPrizeRoutes(app, { ...options.prizes, guard });
  }
  if (options.referrals) {
    registerReferralRoutes(app, options.referrals);
  }
  if (options.account) {
    registerAccountRoutes(app, options.account);
  }
  return app;
}

import type { FastifyBaseLogger, FastifyInstance } from 'fastify';

export type HealthCheck = () => Promise<void>;

export interface HealthChecks {
  postgres: HealthCheck;
  redis: HealthCheck;
}

export type ServiceStatus = 'up' | 'down';

export const HEALTH_CHECK_TIMEOUT_MS = 3000;

async function withTimeout(check: HealthCheck, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('health check timed out')), timeoutMs);
  });
  try {
    await Promise.race([check(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function statusOf(
  name: string,
  check: HealthCheck,
  timeoutMs: number,
  log: FastifyBaseLogger,
): Promise<ServiceStatus> {
  try {
    await withTimeout(check, timeoutMs);
    return 'up';
  } catch (error) {
    log.warn({ err: error, service: name }, 'health check failed');
    return 'down';
  }
}

export function registerHealthRoutes(
  app: FastifyInstance,
  checks: HealthChecks,
  timeoutMs: number = HEALTH_CHECK_TIMEOUT_MS,
): void {
  app.get('/health', async (request, reply) => {
    const [postgres, redis] = await Promise.all([
      statusOf('postgres', checks.postgres, timeoutMs, request.log),
      statusOf('redis', checks.redis, timeoutMs, request.log),
    ]);
    const healthy = postgres === 'up' && redis === 'up';
    reply.code(healthy ? 200 : 503);
    return { status: healthy ? 'ok' : 'unavailable', postgres, redis };
  });
}

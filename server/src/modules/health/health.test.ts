import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../app.js';
import { loadConfig } from '../../config.js';
import { createPostgres, pingPostgres } from '../../db/postgres.js';
import { createRedis, pingRedis } from '../../db/redis.js';
import type { HealthCheck } from './health.routes.js';

const up: HealthCheck = async () => {};
const down: HealthCheck = async () => {
  throw new Error('connection refused');
};
const hangs: HealthCheck = () => new Promise(() => {});

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
});

async function getHealth(postgres: HealthCheck, redis: HealthCheck, timeoutMs?: number) {
  app = buildApp({ checks: { postgres, redis }, healthTimeoutMs: timeoutMs });
  const response = await app.inject({ method: 'GET', url: '/health' });
  return { code: response.statusCode, body: response.json() };
}

describe('GET /health', () => {
  it('returns 200 when both services are up', async () => {
    expect(await getHealth(up, up)).toEqual({
      code: 200,
      body: { status: 'ok', postgres: 'up', redis: 'up' },
    });
  });

  it('returns 503 and names PostgreSQL when it is down', async () => {
    expect(await getHealth(down, up)).toEqual({
      code: 503,
      body: { status: 'unavailable', postgres: 'down', redis: 'up' },
    });
  });

  it('returns 503 and names Redis when it is down', async () => {
    expect(await getHealth(up, down)).toEqual({
      code: 503,
      body: { status: 'unavailable', postgres: 'up', redis: 'down' },
    });
  });

  it('reports a service that never answers as down', async () => {
    const { code, body } = await getHealth(hangs, up, 10);
    expect(code).toBe(503);
    expect(body.postgres).toBe('down');
  });

  it('reaches the real PostgreSQL and Redis', async () => {
    const config = loadConfig();
    const pool = createPostgres(config.databaseUrl);
    const redis = createRedis(config.redisUrl);
    try {
      const result = await getHealth(
        () => pingPostgres(pool),
        () => pingRedis(redis),
      );
      expect(result.code).toBe(200);
    } finally {
      await pool.end();
      redis.disconnect();
    }
  });
});

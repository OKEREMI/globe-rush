import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPostgres, pingPostgres } from './db/postgres.js';
import { createRedis, pingRedis } from './db/redis.js';

const config = loadConfig();
const pool = createPostgres(config.databaseUrl);
const redis = createRedis(config.redisUrl);

const app = buildApp({
  logger: true,
  checks: {
    postgres: () => pingPostgres(pool),
    redis: () => pingRedis(redis),
  },
});

async function shutdown(): Promise<void> {
  await app.close();
  await pool.end();
  redis.disconnect();
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

await app.listen({ host: config.host, port: config.port });

import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPostgres, pingPostgres } from './db/postgres.js';
import { createRedis, pingRedis } from './db/redis.js';
import { ensureDailyPuzzles } from './modules/puzzles/daily.service.js';
import { DevSmsProvider } from './providers/sms/sms.provider.js';

const config = loadConfig();
const pool = createPostgres(config.databaseUrl);
const redis = createRedis(config.redisUrl);

const app = buildApp({
  logger: true,
  checks: {
    postgres: () => pingPostgres(pool),
    redis: () => pingRedis(redis),
  },
  config: { pool, adminToken: config.adminApiToken },
  rounds: { pool, redis, jwtSecret: config.jwtSecret, phoneEncryptionKey: config.phoneEncryptionKey },
  auth: {
    pool,
    redis,
    sms: new DevSmsProvider(),
    secrets: {
      jwtSecret: config.jwtSecret,
      phoneEncryptionKey: config.phoneEncryptionKey,
      phoneHashKey: config.phoneHashKey,
    },
  },
});

async function shutdown(): Promise<void> {
  await app.close();
  await pool.end();
  redis.disconnect();
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

const HOUR_MS = 3600000;
await ensureDailyPuzzles(pool, Date.now());
setInterval(() => void ensureDailyPuzzles(pool, Date.now()), HOUR_MS).unref();

await app.listen({ host: config.host, port: config.port });

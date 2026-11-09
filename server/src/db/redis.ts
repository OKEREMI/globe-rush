import { Redis } from 'ioredis';

export function createRedis(redisUrl: string): Redis {
  const redis = new Redis(redisUrl, {
    connectTimeout: 2000,
    maxRetriesPerRequest: 1,
  });
  // Without a listener, ioredis prints an unhandled-error warning on each retry.
  redis.on('error', (error: Error) => {
    console.error('Redis connection error:', error.message);
  });
  return redis;
}

export async function pingRedis(redis: Redis): Promise<void> {
  await redis.ping();
}

import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { MemoryLimiter, redisLimiter } from './rate-limit.js';

const redis = new Redis(process.env.REDIS_URL!);
afterAll(() => {
  redis.disconnect();
});

describe('rate limiter', () => {
  it('allows up to the limit in a window, then refuses with the seconds left', async () => {
    let now = 0;
    const limiter = new MemoryLimiter(() => now);
    for (let i = 0; i < 5; i += 1) expect((await limiter.hit('k', 5, 60)).allowed).toBe(true);
    expect(await limiter.hit('k', 5, 60)).toEqual({ allowed: false, retryAfter: 60 });
    now = 45_000;
    expect(await limiter.hit('k', 5, 60)).toEqual({ allowed: false, retryAfter: 15 });
    now = 60_000;
    expect((await limiter.hit('k', 5, 60)).allowed).toBe(true); // a new window
    expect((await limiter.hit('other', 5, 60)).allowed).toBe(true); // keys are separate
  });

  it('works the same in Redis, which the server uses', async () => {
    const limiter = redisLimiter(redis);
    const key = `rl:test:${randomUUID()}`;
    for (let i = 0; i < 3; i += 1) expect((await limiter.hit(key, 3, 30)).allowed).toBe(true);
    const refused = await limiter.hit(key, 3, 30);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfter).toBeGreaterThan(0);
    expect(refused.retryAfter).toBeLessThanOrEqual(30);
    await redis.del(key);
  });
});

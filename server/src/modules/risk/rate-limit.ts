import type { FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { AuthError } from '../auth/auth.errors.js';

// Rate limits (M6 step 4). Fixed windows in Redis; the numbers come from
// per-country config. Over the limit, the request is refused with 429 and a
// retry time, and the app shows a calm "please wait a moment".

export interface RateLimiter {
  /** Counts one request for `key`; refused once more than `max` happen in the window. */
  hit(key: string, max: number, windowSeconds: number): Promise<{ allowed: boolean; retryAfter: number }>;
}

declare module 'fastify' {
  interface FastifyInstance {
    limiter: RateLimiter | null;
  }
}

export function redisLimiter(redis: Redis): RateLimiter {
  return {
    async hit(key, max, windowSeconds) {
      // SET NX starts the window once; works on Redis 6 and later (EXPIRE NX needs 7).
      const results = await redis.multi().set(key, '0', 'EX', windowSeconds, 'NX').incr(key).ttl(key).exec();
      const count = Number(results?.[1]?.[1] ?? 0);
      const ttl = Number(results?.[2]?.[1] ?? windowSeconds);
      return { allowed: count <= max, retryAfter: ttl > 0 ? ttl : windowSeconds };
    },
  };
}

/** For tests: the same behaviour without Redis, with a clock that can be moved. */
export class MemoryLimiter implements RateLimiter {
  private readonly windows = new Map<string, { count: number; endsAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async hit(key: string, max: number, windowSeconds: number) {
    const now = this.now();
    let window = this.windows.get(key);
    if (!window || window.endsAt <= now) {
      window = { count: 0, endsAt: now + windowSeconds * 1000 };
      this.windows.set(key, window);
    }
    window.count += 1;
    return { allowed: window.count <= max, retryAfter: Math.max(1, Math.ceil((window.endsAt - now) / 1000)) };
  }
}

/** Refuses the request with 429 once `subject` has used up its allowance for `name`. */
export async function enforceLimit(
  request: FastifyRequest,
  limit: { name: string; subject: string; max: number; windowSeconds: number },
): Promise<void> {
  const limiter = request.server.limiter;
  if (!limiter) return;
  const result = await limiter.hit(`rl:${limit.name}:${limit.subject}`, limit.max, limit.windowSeconds);
  if (!result.allowed) throw new AuthError('rate_limited', 429, result.retryAfter);
}

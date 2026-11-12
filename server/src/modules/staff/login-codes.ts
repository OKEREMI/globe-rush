import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';
import type pg from 'pg';
import type { StaffGuard } from './staff.routes.js';
import { writeAudit } from './staff.service.js';

// Staging only: while there is no SMS provider (SMS_PROVIDER=dev), staff can
// read testers' recent login codes in the console. It exists only when the
// environment is "staging" and the provider is "dev" (stagingLoginCodesEnabled);
// production refuses the dev provider at start-up, and switching to Infobip
// removes it at the next deploy. Phones are stored already masked; codes are
// kept 15 minutes; every view is audited.

export const LOGIN_CODES_WINDOW_MS = 15 * 60_000;
const KEY = 'staging:login-codes';

export interface LoginCodeEntry {
  phone: string;
  code: string;
  sent_at: string;
  expires_at: string;
}

export interface LoginCodeBook {
  record(phone: string, code: string, ttlSeconds: number, nowMs?: number): Promise<void>;
  recent(nowMs: number): Promise<LoginCodeEntry[]>;
}

/** Only on a staging server without an SMS provider. */
export function stagingLoginCodesEnabled(config: { appEnv: string; smsProvider: string }): boolean {
  return config.appEnv === 'staging' && config.smsProvider === 'dev';
}

/** +2348031234521 → 0803•••4521; other numbers keep only their first 4 and last 4 digits. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const national = digits.startsWith('234') ? `0${digits.slice(3)}` : digits;
  if (national.length < 8) return '•••';
  return `${national.slice(0, 4)}•••${national.slice(-4)}`;
}

function entry(phone: string, code: string, ttlSeconds: number, nowMs: number): LoginCodeEntry {
  return {
    phone: maskPhone(phone),
    code,
    sent_at: new Date(nowMs).toISOString(),
    expires_at: new Date(nowMs + ttlSeconds * 1000).toISOString(),
  };
}

const fresh = (list: LoginCodeEntry[], nowMs: number) =>
  list.filter((e) => Date.parse(e.sent_at) > nowMs - LOGIN_CODES_WINDOW_MS);

export class RedisLoginCodeBook implements LoginCodeBook {
  constructor(private readonly redis: Redis) {}

  async record(phone: string, code: string, ttlSeconds: number, nowMs = Date.now()): Promise<void> {
    await this.redis
      .multi()
      .lpush(KEY, JSON.stringify(entry(phone, code, ttlSeconds, nowMs)))
      .ltrim(KEY, 0, 99)
      .pexpire(KEY, LOGIN_CODES_WINDOW_MS)
      .exec();
  }

  async recent(nowMs: number): Promise<LoginCodeEntry[]> {
    const raw = await this.redis.lrange(KEY, 0, 99);
    return fresh(raw.map((r) => JSON.parse(r) as LoginCodeEntry), nowMs);
  }
}

/** For tests. */
export class MemoryLoginCodeBook implements LoginCodeBook {
  private list: LoginCodeEntry[] = [];

  async record(phone: string, code: string, ttlSeconds: number, nowMs = Date.now()): Promise<void> {
    this.list.unshift(entry(phone, code, ttlSeconds, nowMs));
  }

  async recent(nowMs: number): Promise<LoginCodeEntry[]> {
    return fresh(this.list, nowMs);
  }
}

export function registerLoginCodeRoutes(
  app: FastifyInstance,
  deps: { pool: pg.Pool; guard: StaffGuard; book: LoginCodeBook; now?: () => number },
): void {
  const now = deps.now ?? Date.now;
  app.get('/admin/staging/login-codes', { preHandler: deps.guard('reviewer') }, async (request) => {
    const codes = await deps.book.recent(now());
    await writeAudit(deps.pool, {
      actor: `staff:${request.staff!.email}`,
      action: 'view_login_codes',
      entity: 'staging',
      entityId: 'login-codes',
      after: { shown: codes.length },
    });
    return { codes, window_minutes: LOGIN_CODES_WINDOW_MS / 60_000 };
  });
}

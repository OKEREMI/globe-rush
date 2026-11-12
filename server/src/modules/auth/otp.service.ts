import { randomInt, timingSafeEqual } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { SmsProvider } from '../../providers/sms/sms.provider.js';
import { AuthError } from './auth.errors.js';
import { keyedHash } from './phone.js';

export const OTP_TTL_SECONDS = 300;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const MAX_PER_PHONE_PER_HOUR = 5;
const MAX_PER_IP_PER_HOUR = 20;
const HOUR_SECONDS = 3600;
export const DEFAULT_SMS_TIMEOUT_MS = 5000;

// INCR and EXPIRE together, so a counter can never be left without an expiry.
const INCREMENT_WITH_EXPIRY = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return count`;

export interface OtpDeps {
  redis: Redis;
  sms: SmsProvider;
  hashKey: Buffer;
  smsTimeoutMs?: number;
}

async function underLimit(redis: Redis, key: string, limit: number): Promise<boolean> {
  const count = await redis.eval(INCREMENT_WITH_EXPIRY, 1, key, HOUR_SECONDS);
  return Number(count) <= limit;
}

function sendWithTimeout(deps: OtpDeps, phone: string, code: string): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('SMS timed out')),
      deps.smsTimeoutMs ?? DEFAULT_SMS_TIMEOUT_MS,
    );
  });
  return Promise.race([deps.sms.sendOtp(phone, code), timeout]).finally(() => clearTimeout(timer));
}

function hashCode(deps: OtpDeps, phone: string, code: string): string {
  return keyedHash(deps.hashKey, `otp:${phone}`, code);
}

export async function requestOtp(deps: OtpDeps, phone: string, ip: string): Promise<void> {
  const { redis } = deps;
  const id = keyedHash(deps.hashKey, 'otp-key', phone);
  const cooldownKey = `otp:cooldown:${id}`;
  const started = await redis.set(cooldownKey, '1', 'EX', RESEND_COOLDOWN_SECONDS, 'NX');
  if (!started) {
    throw new AuthError('otp_cooldown', 429, await redis.ttl(cooldownKey));
  }
  const allowed =
    (await underLimit(redis, `rl:otp:phone:${id}`, MAX_PER_PHONE_PER_HOUR)) &&
    (await underLimit(redis, `rl:otp:ip:${ip}`, MAX_PER_IP_PER_HOUR));
  if (!allowed) {
    throw new AuthError('rate_limited', 429, HOUR_SECONDS);
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const otpKey = `otp:code:${id}`;
  await redis
    .multi()
    .del(otpKey)
    .hset(otpKey, 'code', hashCode(deps, phone, code), 'attempts', 0)
    .expire(otpKey, OTP_TTL_SECONDS)
    .exec();

  try {
    await sendWithTimeout(deps, phone, code);
  } catch {
    // Nothing was delivered, so let the player try again straight away.
    await redis.del(otpKey, cooldownKey);
    throw new AuthError('sms_unavailable', 503);
  }
}

/** Succeeds once per code: the code is consumed by the first correct attempt. */
export async function verifyOtp(deps: OtpDeps, phone: string, code: string): Promise<void> {
  const { redis } = deps;
  const otpKey = `otp:code:${keyedHash(deps.hashKey, 'otp-key', phone)}`;
  const storedCode = await redis.hget(otpKey, 'code');
  if (!storedCode) {
    throw new AuthError('otp_expired', 400);
  }
  const attempts = await redis.hincrby(otpKey, 'attempts', 1);
  if (attempts > MAX_ATTEMPTS) {
    await redis.del(otpKey);
    throw new AuthError('otp_too_many', 400);
  }
  const matches = timingSafeEqual(Buffer.from(storedCode), Buffer.from(hashCode(deps, phone, code)));
  if (!matches) {
    throw new AuthError('otp_wrong', 400);
  }
  if ((await redis.del(otpKey)) === 0) {
    throw new AuthError('otp_expired', 400);
  }
}

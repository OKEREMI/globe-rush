import { NotAvailableVerifier, type IntegrityVerifier } from '../../providers/integrity/integrity.provider.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { Redis } from 'ioredis';
import type { SmsProvider } from '../../providers/sms/sms.provider.js';
import { AuthError } from './auth.errors.js';
import { recordConsents, setAge, signIn, type AuthSecrets } from './auth.service.js';
import { requestOtp, verifyOtp, type OtpDeps } from './otp.service.js';
import { normalizeNigerianPhone } from './phone.js';
import { assertLiveSession, endSession, refreshSession, verifyAccessClaims } from './session.service.js';

export interface AuthRouteDeps {
  pool: pg.Pool;
  redis: Redis;
  sms: SmsProvider;
  secrets: AuthSecrets;
  smsTimeoutMs?: number;
  /** Play Integrity (M6); "not available" until the app is in Play Console. */
  integrity?: IntegrityVerifier;
}

const phoneField = { type: 'string', maxLength: 20 } as const;

function strictBody(properties: Record<string, object>) {
  return {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  } as const;
}

function parsePhone(raw: string): string {
  const phone = normalizeNigerianPhone(raw);
  if (!phone) {
    throw new AuthError('invalid_phone', 400);
  }
  return phone;
}

export async function authenticatedUserId(request: FastifyRequest, secret: Uint8Array): Promise<string> {
  const header = request.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) {
    throw new AuthError('unauthorized', 401);
  }
  return (await liveClaims(request, secret, header.slice('Bearer '.length))).userId;
}

/** Checks the token's signature, then (when the app has a session pool) that its session is still live. */
async function liveClaims(request: FastifyRequest, secret: Uint8Array, token: string) {
  const claims = await verifyAccessClaims(secret, token);
  const pool = request.server.sessionPool;
  if (pool) await assertLiveSession(pool, claims.userId, claims.sessionId);
  return claims;
}

/** The signed-in user and the session's device, for records that note the device. */
export async function authenticatedSession(
  request: FastifyRequest,
  secret: Uint8Array,
): Promise<{ userId: string; sessionId: string | null }> {
  const header = request.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) {
    throw new AuthError('unauthorized', 401);
  }
  return liveClaims(request, secret, header.slice('Bearer '.length));
}

function registerSignInRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const otp: OtpDeps = {
    redis: deps.redis,
    sms: deps.sms,
    hashKey: deps.secrets.phoneHashKey,
    smsTimeoutMs: deps.smsTimeoutMs,
  };

  app.post<{ Body: { phone: string } }>(
    '/v1/auth/otp/request',
    { schema: { body: strictBody({ phone: phoneField }) } },
    async (request, reply) => {
      await requestOtp(otp, parsePhone(request.body.phone), request.ip);
      return reply.code(202).send({ status: 'sent' });
    },
  );

  app.post<{ Body: { phone: string; code: string; device_id: string; integrity_token?: string } }>(
    '/v1/auth/otp/verify',
    {
      schema: {
        body: {
          ...strictBody({
            phone: phoneField,
            code: { type: 'string', pattern: '^[0-9]{6}$' },
            device_id: { type: 'string', minLength: 16, maxLength: 128 },
          }),
          properties: {
            phone: phoneField,
            code: { type: 'string', pattern: '^[0-9]{6}$' },
            device_id: { type: 'string', minLength: 16, maxLength: 128 },
            // Optional: sent only once the app has Google's Play Integrity library.
            integrity_token: { type: 'string', minLength: 1, maxLength: 8000 },
          },
        },
      },
    },
    async (request) => {
      const phone = parsePhone(request.body.phone);
      await verifyOtp(otp, phone, request.body.code);
      const integrity = await (deps.integrity ?? new NotAvailableVerifier()).verify(request.body.integrity_token);
      return signIn(deps.pool, deps.secrets, { phone, deviceId: request.body.device_id, ip: request.ip, integrity });
    },
  );

  app.post<{ Body: { refresh_token: string } }>(
    '/v1/auth/logout',
    { schema: { body: strictBody({ refresh_token: { type: 'string', maxLength: 128 } }) } },
    async (request, reply) => {
      await endSession(deps.pool, request.body.refresh_token);
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { refresh_token: string } }>(
    '/v1/auth/refresh',
    { schema: { body: strictBody({ refresh_token: { type: 'string', maxLength: 128 } }) } },
    (request) =>
      refreshSession(deps.pool, deps.secrets.jwtSecret, request.body.refresh_token),
  );
}

function registerProfileRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const secret = deps.secrets.jwtSecret;

  app.post<{ Body: { birth_year: number; birth_month: number } }>(
    '/v1/profile/age',
    {
      schema: {
        body: strictBody({
          birth_year: { type: 'integer' },
          birth_month: { type: 'integer', minimum: 1, maximum: 12 },
        }),
      },
    },
    async (request) =>
      setAge(deps.pool, {
        userId: await authenticatedUserId(request, secret),
        birthYear: request.body.birth_year,
        birthMonth: request.body.birth_month,
      }),
  );

  app.post<{ Body: { consents: { document: string; version: string }[] } }>(
    '/v1/consents',
    {
      schema: {
        body: strictBody({
          consents: {
            type: 'array',
            minItems: 1,
            maxItems: 5,
            items: strictBody({
              document: { type: 'string', enum: ['terms', 'privacy'] },
              version: { type: 'string', minLength: 1, maxLength: 40 },
            }),
          },
        }),
      },
    },
    async (request, reply) => {
      const userId = await authenticatedUserId(request, secret);
      await recordConsents(deps.pool, userId, request.body.consents);
      return reply.code(204).send();
    },
  );
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  registerSignInRoutes(app, deps);
  registerProfileRoutes(app, deps);
}

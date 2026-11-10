import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import {
  createStaff,
  listStaff,
  login,
  logout,
  passTotp,
  ROLE_RANK,
  sessionFor,
  setStaffStatus,
  actorOf,
  type Staff,
  type StaffRole,
} from './staff.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    staff?: Staff;
  }
}

export const STAFF_COOKIE = 'gr_staff';
const CSRF_HEADER = 'x-csrf-token';

export interface AdminDeps {
  pool: pg.Pool;
  /** Encrypts authenticator secrets (STAFF_SECRET_KEY). */
  staffKey: Buffer;
  /** Secure cookies everywhere except local development over plain http. */
  secureCookies: boolean;
  /** For finding a player by phone (matched through the keyed hash). */
  phoneHashKey?: Buffer;
  now?: () => number;
}

export type StaffGuard = (role: StaffRole) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

/**
 * Admin routes need a signed-in staff member who passed the authenticator
 * step, with at least [role]. Changes also need the CSRF header.
 */
export function staffGuard(deps: AdminDeps): StaffGuard {
  const now = deps.now ?? Date.now;
  return (role) => async (request, reply) => {
    const session = await sessionFor(deps.pool, request.cookies[STAFF_COOKIE], now());
    if (!session || !session.totp_passed) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
    if (ROLE_RANK[session.role] < ROLE_RANK[role]) {
      return reply.code(403).send({ error: 'forbidden' });
    }
    if (request.method !== 'GET' && request.headers[CSRF_HEADER] !== session.csrf_token) {
      return reply.code(403).send({ error: 'bad_csrf' });
    }
    request.staff = { id: session.id, email: session.email, role: session.role };
  };
}

const credentials = {
  type: 'object',
  additionalProperties: false,
  required: ['email', 'password'],
  properties: {
    email: { type: 'string', minLength: 3, maxLength: 200 },
    password: { type: 'string', minLength: 1, maxLength: 200 },
  },
} as const;

export function registerStaffRoutes(app: FastifyInstance, deps: AdminDeps, guard: StaffGuard): void {
  const { pool } = deps;
  const now = deps.now ?? Date.now;
  void app.register(cookie);

  app.post<{ Body: { email: string; password: string } }>(
    '/admin/auth/login',
    { schema: { body: credentials } },
    async (request, reply) => {
      const { token, csrf } = await login(pool, { ...request.body, nowMs: now() });
      void reply.setCookie(STAFF_COOKIE, token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: deps.secureCookies,
        path: '/',
        maxAge: 12 * 3600,
      });
      return { needs_code: true, csrf };
    },
  );

  app.post<{ Body: { code: string } }>(
    '/admin/auth/code',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['code'],
          properties: { code: { type: 'string', pattern: '^[0-9]{6}$' } },
        },
      },
    },
    async (request) =>
      passTotp(pool, deps.staffKey, { token: request.cookies[STAFF_COOKIE] ?? '', code: request.body.code, nowMs: now() }),
  );

  app.post('/admin/auth/logout', async (request, reply) => {
    await logout(pool, request.cookies[STAFF_COOKIE], now());
    void reply.clearCookie(STAFF_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/admin/auth/me', { preHandler: guard('viewer') }, async (request) => {
    const session = await sessionFor(pool, request.cookies[STAFF_COOKIE], now());
    return { ...request.staff, csrf: session?.csrf_token };
  });

  app.get('/admin/staff', { preHandler: guard('admin') }, () => listStaff(pool));

  app.post<{ Body: { email: string; role: StaffRole } }>(
    '/admin/staff',
    {
      preHandler: guard('admin'),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['email', 'role'],
          properties: {
            email: { type: 'string', pattern: '^[^@\\s]+@[^@\\s]+$', maxLength: 200 },
            role: { type: 'string', enum: ['viewer', 'reviewer', 'admin'] },
          },
        },
      },
    },
    async (request, reply) =>
      reply
        .code(201)
        .send(await createStaff(pool, deps.staffKey, { ...request.body, actor: actorOf(request.staff!) })),
  );

  app.post<{ Params: { id: string }; Body: { status: 'active' | 'disabled' } }>(
    '/admin/staff/:id/status',
    {
      preHandler: guard('admin'),
      schema: {
        params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['status'],
          properties: { status: { type: 'string', enum: ['active', 'disabled'] } },
        },
      },
    },
    async (request) => setStaffStatus(pool, { id: request.params.id, status: request.body.status, actor: request.staff! }),
  );
}

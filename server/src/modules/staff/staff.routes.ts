import { enforceLimit } from '../risk/rate-limit.js';
import { getLiveConfig } from '../config/config.service.js';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { LoginCodeBook } from './login-codes.js';
import {
  createStaff,
  listStaff,
  login,
  logout,
  passTotp,
  ROLE_RANK,
  sessionFor,
  activeSession,
  changePassword,
  resetStaffPassword,
  resetStaffTotp,
  setStaffRole,
  IDLE_MINUTES,
  setStaffStatus,
  actorOf,
  type Staff,
  type StaffRole,
} from './staff.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    staff?: Staff;
    /** The signed-in staff session (kept when changing your own password). */
    staffSessionId?: string;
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
  /** Folder with the console's index.html, app.js and style.css (repo /admin). */
  uiDir?: string;
  now?: () => number;
  /** Staging only (SMS_PROVIDER=dev): recent login codes for the console. Absent everywhere else. */
  loginCodes?: LoginCodeBook;
}

export type StaffGuard = (role: StaffRole) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

/**
 * Admin routes need a signed-in staff member who passed the authenticator
 * step, with at least [role]. Changes also need the CSRF header.
 */
export function staffGuard(deps: AdminDeps): StaffGuard {
  const now = deps.now ?? Date.now;
  return (role) => async (request, reply) => {
    const found = await activeSession(deps.pool, request.cookies[STAFF_COOKIE], now());
    if (found && 'idle' in found) return reply.code(401).send({ error: 'session_idle' });
    const session = found?.session;
    if (!session || !session.totp_passed) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
    if (ROLE_RANK[session.role] < ROLE_RANK[role]) {
      return reply.code(403).send({ error: 'forbidden' });
    }
    if (request.method !== 'GET' && request.headers[CSRF_HEADER] !== session.csrf_token) {
      return reply.code(403).send({ error: 'bad_csrf' });
    }
    // A temporary password must be changed before anything else works.
    if (session.must_change_password && !PASSWORD_CHANGE_ROUTES.has(request.routeOptions.url ?? '')) {
      return reply.code(403).send({ error: 'password_change_required' });
    }
    request.staff = { id: session.id, email: session.email, role: session.role };
    request.staffSessionId = session.session_id;
  };
}

/** What a session with a temporary password may still use. */
const PASSWORD_CHANGE_ROUTES = new Set(['/admin/auth/me', '/admin/auth/password']);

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
      // Per address, on top of the per-login lock after 5 wrong passwords.
      const limits = (await getLiveConfig(pool, 'NG'))?.config.rate_limits;
      if (limits) await enforceLimit(request, { name: 'staff-login', subject: request.ip, max: limits.staff_logins_per_15_minutes, windowSeconds: 900 });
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
    return {
      ...request.staff,
      csrf: session?.csrf_token,
      idle_minutes: IDLE_MINUTES,
      must_change_password: session?.must_change_password ?? false,
      // The console shows "Login codes" only when the server has the page.
      login_codes: Boolean(deps.loginCodes),
    };
  });

  app.post<{ Body: { current_password: string; new_password: string; code: string } }>(
    '/admin/auth/password',
    {
      preHandler: guard('viewer'),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['current_password', 'new_password', 'code'],
          properties: {
            current_password: { type: 'string', minLength: 1, maxLength: 200 },
            new_password: { type: 'string', minLength: 1, maxLength: 400 },
            code: { type: 'string', pattern: '^[0-9]{6}$' },
          },
        },
      },
    },
    async (request) =>
      changePassword(pool, deps.staffKey, {
        staffId: request.staff!.id,
        sessionId: request.staffSessionId!,
        currentPassword: request.body.current_password,
        newPassword: request.body.new_password,
        code: request.body.code,
        nowMs: now(),
      }),
  );

  const staffParams = { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } as const;

  app.post<{ Params: { id: string } }>(
    '/admin/staff/:id/reset-password',
    { preHandler: guard('admin'), schema: { params: staffParams } },
    async (request) => resetStaffPassword(pool, { id: request.params.id, actor: request.staff! }),
  );

  app.post<{ Params: { id: string } }>(
    '/admin/staff/:id/reset-2fa',
    { preHandler: guard('admin'), schema: { params: staffParams } },
    async (request) => resetStaffTotp(pool, deps.staffKey, { id: request.params.id, actor: request.staff! }),
  );

  app.get('/admin/staff', { preHandler: guard('admin') }, () => listStaff(pool));

  app.post<{ Params: { id: string }; Body: { role: StaffRole } }>(
    '/admin/staff/:id/role',
    {
      preHandler: guard('admin'),
      schema: {
        params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['role'],
          properties: { role: { type: 'string', enum: ['viewer', 'reviewer', 'admin'] } },
        },
      },
    },
    async (request) => setStaffRole(pool, { id: request.params.id, role: request.body.role, actor: request.staff! }),
  );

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

const UI_FILES: Record<string, { type: string; path?: string; cache?: string }> = {
  'index.html': { type: 'text/html; charset=utf-8' },
  'style.css': { type: 'text/css; charset=utf-8' },
  'core.js': { type: 'text/javascript; charset=utf-8' },
  'table.js': { type: 'text/javascript; charset=utf-8' },
  'app.js': { type: 'text/javascript; charset=utf-8' },
  // The brand fonts (SIL Open Font License, see admin/fonts). They never change, so browsers keep them a week.
  'Inter.ttf': { type: 'font/ttf', path: 'fonts/Inter.ttf', cache: 'public, max-age=604800' },
  'Fredoka.ttf': { type: 'font/ttf', path: 'fonts/Fredoka.ttf', cache: 'public, max-age=604800' },
};

/**
 * Cache-busting: every reference to a console file inside index.html and
 * style.css gets a fingerprint of that file's contents (app.js?v=1a2b3c4d5e).
 * After an update the page asks for new addresses, so no browser or proxy can
 * keep running old code (found in the M5 test: Ctrl+Shift+R was needed).
 */
export function versionedUiFiles(files: Map<string, Buffer>): Map<string, Buffer> {
  const fingerprint = (body: Buffer) => createHash('sha256').update(body).digest('hex').slice(0, 10);
  const versions = new Map<string, string>();
  const stamp = (body: Buffer) =>
    Buffer.from(
      body.toString('utf8').replace(/\/admin-ui\/([A-Za-z0-9._-]+)(?=["')])/g, (whole, name: string) =>
        versions.has(name) ? `/admin-ui/${name}?v=${versions.get(name)}` : whole,
      ),
      'utf8',
    );
  const out = new Map(files);
  for (const [name, body] of files) if (name !== 'style.css' && name !== 'index.html') versions.set(name, fingerprint(body));
  const css = files.get('style.css');
  if (css) {
    out.set('style.css', stamp(css));
    versions.set('style.css', fingerprint(out.get('style.css')!));
  }
  const html = files.get('index.html');
  if (html) out.set('index.html', stamp(html));
  return out;
}

/** Serves the admin console's files (an allow-list) with strict security headers. */
export function registerAdminUi(app: FastifyInstance, uiDir: string): void {
  const raw = new Map<string, Buffer>();
  for (const [name, spec] of Object.entries(UI_FILES)) {
    try {
      raw.set(name, readFileSync(join(uiDir, spec.path ?? name)));
    } catch {
      // Missing in this deployment: that file answers 404.
    }
  }
  const files = versionedUiFiles(raw);
  const send = (name: string, reply: FastifyReply) => {
    const body = files.get(name);
    const spec = UI_FILES[name];
    if (!body || !spec) return reply.code(404).send({ error: 'not_found' });
    return reply
      .header('content-type', spec.type)
      .header('cache-control', spec.cache ?? 'no-store')
      .header('x-frame-options', 'DENY')
      .header('x-content-type-options', 'nosniff')
      .header('referrer-policy', 'no-referrer')
      .header(
        'content-security-policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      )
      .send(body);
  };
  app.get('/admin-ui', (_request, reply) => send('index.html', reply));
  app.get<{ Params: { file: string } }>('/admin-ui/:file', (request, reply) => send(request.params.file, reply));
}

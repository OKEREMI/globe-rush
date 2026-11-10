import { createHash, randomBytes } from 'node:crypto';
import type pg from 'pg';
import { decryptText, encryptText } from '../auth/phone.js';
import { hashPassword, matchingStep, newTotpSecret, otpauthUrl, verifyPassword } from './totp.js';

// Staff logins (decision T13): email and password, then a 6-digit
// authenticator code. Every change is written to audit_log.

type Db = pg.Pool | pg.PoolClient;

export type StaffRole = 'viewer' | 'reviewer' | 'admin';
export const ROLE_RANK: Record<StaffRole, number> = { viewer: 1, reviewer: 2, admin: 3 };

const SESSION_HOURS = 12;
/** Staff are signed out after this long without activity (owner, 2026-11-10). */
export const IDLE_MINUTES = 15;
/** last_active_at is written at most this often, to keep writes low. */
const ACTIVITY_WRITE_MS = 30_000;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export interface Staff {
  id: string;
  email: string;
  role: StaffRole;
}

export class StaffAuthError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode = 401,
  ) {
    super(code);
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

export async function writeAudit(
  db: Db,
  entry: { actor: string; action: string; entity: string; entityId: string; before?: unknown; after?: unknown },
): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (actor, action, entity, entity_id, before, after) VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      entry.actor,
      entry.action,
      entry.entity,
      entry.entityId,
      entry.before === undefined ? null : JSON.stringify(entry.before),
      entry.after === undefined ? null : JSON.stringify(entry.after),
    ],
  );
}

export function actorOf(staff: Staff): string {
  return `staff:${staff.email}`;
}

/** Creates a staff member. Returns the one-time password and authenticator setup. */
export async function createStaff(
  db: Db,
  key: Buffer,
  input: { email: string; role: StaffRole; actor: string; password?: string },
) {
  const email = input.email.trim().toLowerCase();
  const password = input.password ?? randomBytes(12).toString('base64url');
  const secret = newTotpSecret();
  const result = await db.query<{ id: string }>(
    `INSERT INTO staff_users (email, password_hash, totp_secret, role) VALUES ($1, $2, $3, $4) RETURNING id`,
    [email, await hashPassword(password), encryptText(key, secret), input.role],
  );
  const id = result.rows[0]!.id;
  await writeAudit(db, { actor: input.actor, action: 'create', entity: 'staff_user', entityId: id, after: { email, role: input.role } });
  return { id, email, role: input.role, password, totp_secret: secret, otpauth_url: otpauthUrl(email, secret) };
}

interface StaffRow {
  id: string;
  email: string;
  password_hash: string;
  totp_secret: string;
  role: StaffRole;
  status: string;
  failed_logins: number;
  locked_until: Date | null;
  last_totp_step: string | null;
}

async function recordFailure(db: Db, staff: StaffRow, nowMs: number): Promise<never> {
  const failed = staff.failed_logins + 1;
  const lock = failed >= MAX_FAILED;
  await db.query(
    `UPDATE staff_users SET failed_logins = $2, locked_until = to_timestamp($3::bigint / 1000.0) WHERE id = $1`,
    [staff.id, lock ? 0 : failed, lock ? nowMs + LOCK_MINUTES * 60_000 : null],
  );
  if (failed >= MAX_FAILED) {
    await writeAudit(db, { actor: `staff:${staff.email}`, action: 'locked', entity: 'staff_user', entityId: staff.id });
  }
  throw new StaffAuthError('invalid_login');
}

/** Step 1: email and password. The session can do nothing until step 2. */
export async function login(db: pg.Pool, input: { email: string; password: string; nowMs: number }) {
  const found = await db.query<StaffRow>('SELECT * FROM staff_users WHERE email = $1', [
    input.email.trim().toLowerCase(),
  ]);
  const staff = found.rows[0];
  if (!staff || staff.status !== 'active') throw new StaffAuthError('invalid_login');
  if (staff.locked_until && staff.locked_until.getTime() > input.nowMs) throw new StaffAuthError('locked', 423);
  if (!(await verifyPassword(input.password, staff.password_hash))) return recordFailure(db, staff, input.nowMs);
  const token = randomBytes(32).toString('base64url');
  const csrf = randomBytes(24).toString('base64url');
  await db.query(
    `INSERT INTO staff_sessions (staff_id, token_hash, csrf_token, expires_at, last_active_at)
     VALUES ($1, $2, $3, to_timestamp($4 / 1000.0) + make_interval(hours => $5), to_timestamp($4 / 1000.0))`,
    [staff.id, hashToken(token), csrf, input.nowMs, SESSION_HOURS],
  );
  return { token, csrf };
}

interface SessionRow {
  session_id: string;
  totp_passed: boolean;
  csrf_token: string;
  id: string;
  email: string;
  role: StaffRole;
  last_active_at: Date;
}

export async function sessionFor(db: Db, token: string | undefined, nowMs: number): Promise<SessionRow | null> {
  if (!token) return null;
  const result = await db.query<SessionRow>(
    `SELECT s.id AS session_id, s.totp_passed, s.csrf_token, s.last_active_at, u.id, u.email, u.role
     FROM staff_sessions s JOIN staff_users u ON u.id = s.staff_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > to_timestamp($2 / 1000.0)
       AND u.status = 'active'`,
    [hashToken(token), nowMs],
  );
  return result.rows[0] ?? null;
}

/**
 * A signed-in session that is still in use. After 15 minutes without a
 * request the session is ended for good (the server decides, not the
 * browser) and 'idle' comes back; otherwise its activity time moves on.
 */
export async function activeSession(
  db: Db,
  token: string | undefined,
  nowMs: number,
): Promise<{ session: SessionRow } | { idle: true } | null> {
  const session = await sessionFor(db, token, nowMs);
  if (!session) return null;
  const quietMs = nowMs - session.last_active_at.getTime();
  if (quietMs > IDLE_MINUTES * 60_000) {
    await db.query(
      `UPDATE staff_sessions SET revoked_at = to_timestamp($2 / 1000.0) WHERE id = $1 AND revoked_at IS NULL`,
      [session.session_id, nowMs],
    );
    if (session.totp_passed) {
      await writeAudit(db, { actor: `staff:${session.email}`, action: 'signed_out_idle', entity: 'staff_user', entityId: session.id });
    }
    return { idle: true };
  }
  if (quietMs > ACTIVITY_WRITE_MS) {
    await db.query('UPDATE staff_sessions SET last_active_at = to_timestamp($2 / 1000.0) WHERE id = $1', [session.session_id, nowMs]);
  }
  return { session };
}

/** Step 2: the authenticator code. Each code works once. */
export async function passTotp(db: pg.Pool, key: Buffer, input: { token: string; code: string; nowMs: number }) {
  const session = await sessionFor(db, input.token, input.nowMs);
  if (!session) throw new StaffAuthError('unauthorized');
  const found = await db.query<StaffRow>('SELECT * FROM staff_users WHERE id = $1', [session.id]);
  const staff = found.rows[0]!;
  if (staff.locked_until && staff.locked_until.getTime() > input.nowMs) throw new StaffAuthError('locked', 423);
  const step = matchingStep(decryptText(key, staff.totp_secret), input.code, input.nowMs);
  const lastStep = staff.last_totp_step === null ? -1 : Number(staff.last_totp_step);
  if (step === null || step <= lastStep) return recordFailure(db, staff, input.nowMs);
  await db.query(
    `UPDATE staff_users SET last_totp_step = $2, failed_logins = 0, locked_until = NULL,
       last_login_at = to_timestamp($3 / 1000.0) WHERE id = $1`,
    [staff.id, step, input.nowMs],
  );
  await db.query('UPDATE staff_sessions SET totp_passed = true WHERE id = $1', [session.session_id]);
  await writeAudit(db, { actor: `staff:${staff.email}`, action: 'login', entity: 'staff_user', entityId: staff.id });
  return { email: staff.email, role: staff.role, csrf: session.csrf_token };
}

export async function logout(db: pg.Pool, token: string | undefined, nowMs: number): Promise<void> {
  if (!token) return;
  await db.query(
    `UPDATE staff_sessions SET revoked_at = to_timestamp($2 / 1000.0) WHERE token_hash = $1 AND revoked_at IS NULL`,
    [hashToken(token), nowMs],
  );
}

export async function listStaff(db: Db) {
  const result = await db.query(
    `SELECT id, email, role, status, last_login_at, created_at FROM staff_users ORDER BY created_at`,
  );
  return result.rows;
}

/** Changes another staff member's role; their sessions end so the new role applies at once. */
export async function setStaffRole(db: pg.Pool, input: { id: string; role: StaffRole; actor: Staff }) {
  if (input.id === input.actor.id) throw new StaffAuthError('cannot_change_own_role', 409);
  const before = await db.query<{ role: StaffRole }>('SELECT role FROM staff_users WHERE id = $1', [input.id]);
  if (!before.rows[0]) throw new StaffAuthError('unknown_staff', 404);
  if (before.rows[0].role === input.role) return { id: input.id, role: input.role };
  await db.query('UPDATE staff_users SET role = $2 WHERE id = $1', [input.id, input.role]);
  await db.query('UPDATE staff_sessions SET revoked_at = now() WHERE staff_id = $1 AND revoked_at IS NULL', [input.id]);
  await writeAudit(db, {
    actor: actorOf(input.actor), action: 'set_role', entity: 'staff_user', entityId: input.id,
    before: { role: before.rows[0].role }, after: { role: input.role },
  });
  return { id: input.id, role: input.role };
}

export async function setStaffStatus(db: pg.Pool, input: { id: string; status: 'active' | 'disabled'; actor: Staff }) {
  if (input.id === input.actor.id) throw new StaffAuthError('cannot_disable_self', 409);
  const result = await db.query('UPDATE staff_users SET status = $2 WHERE id = $1', [input.id, input.status]);
  if (!result.rowCount) throw new StaffAuthError('unknown_staff', 404);
  if (input.status === 'disabled') {
    await db.query('UPDATE staff_sessions SET revoked_at = now() WHERE staff_id = $1 AND revoked_at IS NULL', [input.id]);
  }
  await writeAudit(db, { actor: actorOf(input.actor), action: `set_${input.status}`, entity: 'staff_user', entityId: input.id });
  return { id: input.id, status: input.status };
}

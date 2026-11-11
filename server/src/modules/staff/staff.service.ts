import { createHash, randomBytes } from 'node:crypto';
import type pg from 'pg';
import { decryptText, encryptText } from '../auth/phone.js';
import { passwordProblem, temporaryPassword } from './passwords.js';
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

/**
 * Creates a staff member with a temporary password, which must be changed at
 * the first sign-in. Returns it and the authenticator setup, once.
 */
export async function createStaff(
  db: Db,
  key: Buffer,
  input: { email: string; role: StaffRole; actor: string; password?: string },
) {
  const email = input.email.trim().toLowerCase();
  const password = input.password ?? temporaryPassword();
  const secret = newTotpSecret();
  const result = await db.query<{ id: string }>(
    `INSERT INTO staff_users (email, password_hash, totp_secret, role, must_change_password) VALUES ($1, $2, $3, $4, true) RETURNING id`,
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
  must_change_password: boolean;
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
  must_change_password: boolean;
}

export async function sessionFor(db: Db, token: string | undefined, nowMs: number): Promise<SessionRow | null> {
  if (!token) return null;
  const result = await db.query<SessionRow>(
    `SELECT s.id AS session_id, s.totp_passed, s.csrf_token, s.last_active_at, u.id, u.email, u.role, u.must_change_password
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
  return { email: staff.email, role: staff.role, csrf: session.csrf_token, must_change_password: staff.must_change_password };
}

/** Counts a wrong current password or code toward the 15-minute lock, without signing the person out. */
async function countFailure(db: Db, staff: StaffRow, nowMs: number, code: string): Promise<never> {
  try {
    await recordFailure(db, staff, nowMs);
  } catch {
    // recordFailure always throws invalid_login; here the person stays signed in.
  }
  throw new StaffAuthError(code, 400);
}

/**
 * Changes your own password: needs the current one and a fresh 6-digit code.
 * Other sessions end; this one stays. Nothing about the password is logged.
 */
export async function changePassword(
  db: pg.Pool,
  key: Buffer,
  input: { staffId: string; sessionId: string; currentPassword: string; newPassword: string; code: string; nowMs: number },
) {
  const found = await db.query<StaffRow>('SELECT * FROM staff_users WHERE id = $1', [input.staffId]);
  const staff = found.rows[0];
  if (!staff) throw new StaffAuthError('unauthorized');
  if (staff.locked_until && staff.locked_until.getTime() > input.nowMs) throw new StaffAuthError('locked', 423);
  if (!(await verifyPassword(input.currentPassword, staff.password_hash))) return countFailure(db, staff, input.nowMs, 'wrong_current_password');
  const step = matchingStep(decryptText(key, staff.totp_secret), input.code, input.nowMs);
  const lastStep = staff.last_totp_step === null ? -1 : Number(staff.last_totp_step);
  if (step === null || step <= lastStep) return countFailure(db, staff, input.nowMs, 'wrong_code');
  const problem = passwordProblem(input.newPassword, { email: staff.email, current: input.currentPassword });
  if (problem) throw new StaffAuthError(problem, 400);
  await db.query(
    `UPDATE staff_users SET password_hash = $2, must_change_password = false, password_changed_at = to_timestamp($3 / 1000.0),
       last_totp_step = $4, failed_logins = 0, locked_until = NULL WHERE id = $1`,
    [staff.id, await hashPassword(input.newPassword), input.nowMs, step],
  );
  await db.query(
    `UPDATE staff_sessions SET revoked_at = to_timestamp($3 / 1000.0) WHERE staff_id = $1 AND id <> $2 AND revoked_at IS NULL`,
    [staff.id, input.sessionId, input.nowMs],
  );
  await writeAudit(db, { actor: `staff:${staff.email}`, action: 'change_password', entity: 'staff_user', entityId: staff.id });
  return { changed: true };
}

/**
 * An admin resets another staff member's password: a new temporary one,
 * shown once to that admin to hand over privately; it must be changed at the
 * next sign-in. Their sessions end. Never your own.
 */
export async function resetStaffPassword(db: pg.Pool, input: { id: string; actor: Staff }) {
  if (input.id === input.actor.id) throw new StaffAuthError('cannot_reset_self', 409);
  const password = temporaryPassword();
  const result = await db.query<{ email: string }>(
    `UPDATE staff_users SET password_hash = $2, must_change_password = true, failed_logins = 0, locked_until = NULL
     WHERE id = $1 RETURNING email`,
    [input.id, await hashPassword(password)],
  );
  if (!result.rows[0]) throw new StaffAuthError('unknown_staff', 404);
  await db.query('UPDATE staff_sessions SET revoked_at = now() WHERE staff_id = $1 AND revoked_at IS NULL', [input.id]);
  await writeAudit(db, { actor: actorOf(input.actor), action: 'reset_password', entity: 'staff_user', entityId: input.id });
  return { id: input.id, email: result.rows[0].email, password };
}

/**
 * An admin resets another staff member's authenticator (a lost phone): a new
 * key, shown once, and a new temporary password, since the person must set
 * both up again. Their sessions end. Never your own.
 */
export async function resetStaffTotp(db: pg.Pool, key: Buffer, input: { id: string; actor: Staff }) {
  if (input.id === input.actor.id) throw new StaffAuthError('cannot_reset_self', 409);
  const secret = newTotpSecret();
  const password = temporaryPassword();
  const result = await db.query<{ email: string }>(
    `UPDATE staff_users SET totp_secret = $2, last_totp_step = NULL, password_hash = $3, must_change_password = true,
       failed_logins = 0, locked_until = NULL WHERE id = $1 RETURNING email`,
    [input.id, encryptText(key, secret), await hashPassword(password)],
  );
  if (!result.rows[0]) throw new StaffAuthError('unknown_staff', 404);
  await db.query('UPDATE staff_sessions SET revoked_at = now() WHERE staff_id = $1 AND revoked_at IS NULL', [input.id]);
  await writeAudit(db, { actor: actorOf(input.actor), action: 'reset_2fa', entity: 'staff_user', entityId: input.id });
  const email = result.rows[0].email;
  return { id: input.id, email, password, totp_secret: secret, otpauth_url: otpauthUrl(email, secret) };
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
    `SELECT id, email, role, status, last_login_at, created_at, must_change_password, password_changed_at FROM staff_users ORDER BY created_at`,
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

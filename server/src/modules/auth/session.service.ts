import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type pg from 'pg';
import { AuthError } from './auth.errors.js';

const ACCESS_TOKEN_LIFETIME = '15m';
const SESSION_DAYS = 30;
// A phone on a poor connection can resend a refresh it never got an answer to.
const RETRY_GRACE_SECONDS = 30;
const JWT_ALGORITHM = 'HS256';

export interface UserSummary {
  id: string;
  age_set: boolean;
  is_adult: boolean;
  wallet_frozen: boolean;
}

export interface Tokens {
  access_token: string;
  refresh_token: string;
}

type Db = pg.Pool | pg.PoolClient;

function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

function signAccessToken(secret: Uint8Array, userId: string, sessionId: string): Promise<string> {
  return new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: JWT_ALGORITHM })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_LIFETIME)
    .sign(secret);
}

/** Returns the user id, or throws when the access token is not valid. */
export async function verifyAccessToken(secret: Uint8Array, token: string): Promise<string> {
  return (await verifyAccessClaims(secret, token)).userId;
}

/** The user and session behind a valid access token. */
export async function verifyAccessClaims(
  secret: Uint8Array,
  token: string,
): Promise<{ userId: string; sessionId: string | null }> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: [JWT_ALGORITHM] });
    if (!payload.sub) {
      throw new Error('token has no subject');
    }
    const sid = typeof payload.sid === 'string' ? payload.sid : null;
    return { userId: payload.sub, sessionId: sid };
  } catch {
    throw new AuthError('unauthorized', 401);
  }
}

/**
 * Every request (decision S19): the access token's session must still be
 * live (not signed out, not expired) and the account not deleted. Closes the
 * up-to-15-minute window a signed access token would otherwise stay valid.
 */
export async function assertLiveSession(db: Db, userId: string, sessionId: string | null): Promise<void> {
  if (!sessionId) throw new AuthError('unauthorized', 401);
  const live = await db.query(
    `SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now() AND u.status <> 'deleted'`,
    [sessionId, userId],
  );
  if (!live.rowCount) throw new AuthError('unauthorized', 401);
}

export async function readUserSummary(db: Db, userId: string): Promise<UserSummary> {
  const result = await db.query<UserSummary>(
    `SELECT id,
            birth_year IS NOT NULL AS age_set,
            COALESCE(adult_from <= (now() AT TIME ZONE 'UTC')::date, false) AS is_adult,
            wallet_frozen_at IS NOT NULL AS wallet_frozen
     FROM users WHERE id = $1`,
    [userId],
  );
  return result.rows[0]!;
}

export async function createSession(
  db: Db,
  secret: Uint8Array,
  userId: string,
  deviceId: string,
): Promise<Tokens> {
  const refreshToken = newRefreshToken();
  const result = await db.query<{ id: string }>(
    `INSERT INTO sessions (user_id, device_id, refresh_token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(days => $4)) RETURNING id`,
    [userId, deviceId, hashToken(refreshToken), SESSION_DAYS],
  );
  return {
    access_token: await signAccessToken(secret, userId, result.rows[0]!.id),
    refresh_token: refreshToken,
  };
}

interface SessionRow {
  id: string;
  user_id: string;
  device_id: string;
}

const ROTATE_RETURNING = 'RETURNING id, user_id, device_id';

async function rotate(pool: pg.Pool, oldHash: string, newHash: string): Promise<SessionRow | null> {
  const result = await pool.query<SessionRow>(
    `UPDATE sessions
     SET previous_refresh_token_hash = refresh_token_hash, refresh_token_hash = $2,
         rotated_at = now(), expires_at = now() + make_interval(days => $3)
     WHERE refresh_token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
     ${ROTATE_RETURNING}`,
    [oldHash, newHash, SESSION_DAYS],
  );
  return result.rows[0] ?? null;
}

/** A recent retry of the previous token rotates again; anything older is theft. */
async function rotateRetryOrRevoke(
  pool: pg.Pool,
  oldHash: string,
  newHash: string,
): Promise<SessionRow> {
  const retried = await pool.query<SessionRow>(
    `UPDATE sessions
     SET refresh_token_hash = $2, rotated_at = now()
     WHERE previous_refresh_token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
       AND rotated_at > now() - make_interval(secs => $3)
     ${ROTATE_RETURNING}`,
    [oldHash, newHash, RETRY_GRACE_SECONDS],
  );
  if (retried.rows[0]) {
    return retried.rows[0];
  }
  await pool.query(
    'UPDATE sessions SET revoked_at = now() WHERE previous_refresh_token_hash = $1',
    [oldHash],
  );
  throw new AuthError('invalid_refresh_token', 401);
}

/** Safe to repeat: an unknown or already ended token simply does nothing. */
export async function endSession(pool: pg.Pool, refreshToken: string): Promise<void> {
  await pool.query(
    'UPDATE sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL',
    [hashToken(refreshToken)],
  );
}

export async function refreshSession(
  pool: pg.Pool,
  secret: Uint8Array,
  refreshToken: string,
): Promise<Tokens & { user: UserSummary }> {
  const oldHash = hashToken(refreshToken);
  const next = newRefreshToken();
  const newHash = hashToken(next);
  const session =
    (await rotate(pool, oldHash, newHash)) ?? (await rotateRetryOrRevoke(pool, oldHash, newHash));

  const status = await pool.query<{ status: string }>('SELECT status FROM users WHERE id = $1', [
    session.user_id,
  ]);
  if (status.rows[0]!.status === 'banned') {
    await pool.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [session.id]);
    throw new AuthError('banned', 403);
  }
  await pool.query('UPDATE devices SET last_seen = now() WHERE id = $1', [session.device_id]);
  return {
    access_token: await signAccessToken(secret, session.user_id, session.id),
    refresh_token: next,
    user: await readUserSummary(pool, session.user_id),
  };
}

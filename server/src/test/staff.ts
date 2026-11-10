import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { hashToken, type StaffRole } from '../modules/staff/staff.service.js';

export const TEST_STAFF_KEY = randomBytes(32);

/**
 * A signed-in staff member who has passed the authenticator step, for tests
 * of admin endpoints. Returns the headers a browser would send.
 */
export async function staffHeaders(pool: pg.Pool, role: StaffRole = 'admin'): Promise<Record<string, string>> {
  const email = `${role}-${randomUUID().slice(0, 8)}@test.globerush`;
  const staff = await pool.query<{ id: string }>(
    `INSERT INTO staff_users (email, password_hash, totp_secret, role) VALUES ($1, 'unused', 'unused', $2) RETURNING id`,
    [email, role],
  );
  const token = randomBytes(32).toString('base64url');
  const csrf = randomBytes(24).toString('base64url');
  await pool.query(
    `INSERT INTO staff_sessions (staff_id, token_hash, csrf_token, totp_passed, expires_at)
     VALUES ($1, $2, $3, true, now() + interval '1 hour')`,
    [staff.rows[0]!.id, hashToken(token), csrf],
  );
  return { cookie: `gr_staff=${token}`, 'x-csrf-token': csrf };
}

import type { IntegrityResult } from '../../providers/integrity/integrity.provider.js';
import { checkDeviceFarm } from '../risk/account-checks.js';
import { checkNetwork, recordNetwork } from '../risk/network.js';
import { raiseFlag } from '../risk/risk.service.js';
import type pg from 'pg';
import { writeAudit } from '../staff/staff.service.js';
import { withTransaction } from '../../db/postgres.js';
import { configForUser, getLiveConfig } from '../config/config.service.js';
import { AuthError } from './auth.errors.js';
import { ADULT_AGE, ageReachedOn, hasReachedAge, isValidBirthDate } from './age.js';
import { encryptPhone, keyedHash } from './phone.js';
import { createSession, readUserSummary, type Tokens, type UserSummary } from './session.service.js';

export interface AuthSecrets {
  jwtSecret: Uint8Array;
  phoneEncryptionKey: Buffer;
  phoneHashKey: Buffer;
}

const COUNTRY_FOR_PLUS_234 = 'NG';

interface UserRow {
  id: string;
  status: string;
  country: string;
}

async function findOrCreateUser(
  client: pg.PoolClient,
  secrets: AuthSecrets,
  phone: string,
): Promise<UserRow & { created: boolean }> {
  const phoneHash = keyedHash(secrets.phoneHashKey, 'phone', phone);
  const inserted = await client.query(
    `INSERT INTO users (phone_encrypted, phone_hash, phone_last4, country) VALUES ($1, $2, $3, $4)
     ON CONFLICT (phone_hash) DO NOTHING`,
    [encryptPhone(secrets.phoneEncryptionKey, phone), phoneHash, phone.slice(-4), COUNTRY_FOR_PLUS_234],
  );
  const result = await client.query<UserRow>(
    'SELECT id, status, country FROM users WHERE phone_hash = $1 FOR UPDATE',
    [phoneHash],
  );
  return { ...result.rows[0]!, created: inserted.rowCount === 1 };
}

/** What a reviewer reads for each sign-in signal (never shown to players). */
const SIGN_IN_REASONS: Record<string, string> = {
  multiple_accounts_on_device: 'Another account already signs in on this device.',
  phone_reverified_after_inactivity: 'The number was verified again on a new device after a long time unused (it may have been reassigned).',
};

async function addRiskFlag(
  client: pg.PoolClient,
  userId: string,
  signal: string,
  details: object,
): Promise<void> {
  await raiseFlag(client, { userId, signal, reasons: [SIGN_IN_REASONS[signal] ?? signal], details });
}

/** C9: a number returning on a new device may have been reassigned. */
async function freezeWalletIfRecycled(client: pg.PoolClient, user: UserRow): Promise<void> {
  const live = await getLiveConfig(client, user.country);
  if (!live) {
    throw new Error(`No config for country ${user.country}`);
  }
  const result = await client.query<{ inactive: boolean }>(
    `SELECT COALESCE(MAX(last_seen) <= now() - make_interval(days => $2), false) AS inactive
     FROM devices WHERE user_id = $1`,
    [user.id, live.config.phone_reverify_inactive_days],
  );
  if (!result.rows[0]!.inactive) {
    return;
  }
  await client.query('UPDATE users SET wallet_frozen_at = now() WHERE id = $1', [user.id]);
  await addRiskFlag(client, user.id, 'phone_reverified_after_inactivity', {});
  await client.query(
    `INSERT INTO audit_log (actor, action, entity, entity_id)
     VALUES ('system', 'wallet.freeze', 'user', $1)`,
    [user.id],
  );
}

/** One account per device: extra accounts are allowed but flagged for review. */
async function flagIfDeviceShared(
  client: pg.PoolClient,
  userId: string,
  deviceHash: string,
): Promise<void> {
  const result = await client.query(
    `SELECT 1 FROM devices d JOIN users u ON u.id = d.user_id
     WHERE d.device_hash = $1 AND d.user_id <> $2 AND u.status <> 'deleted' LIMIT 1`,
    [deviceHash, userId],
  );
  if (result.rowCount !== 0) {
    await addRiskFlag(client, userId, 'multiple_accounts_on_device', {});
  }
}

async function recordDevice(
  client: pg.PoolClient,
  user: UserRow,
  deviceHash: string,
): Promise<string> {
  const known = await client.query<{ id: string }>(
    'UPDATE devices SET last_seen = now() WHERE user_id = $1 AND device_hash = $2 RETURNING id',
    [user.id, deviceHash],
  );
  if (known.rows[0]) {
    return known.rows[0].id;
  }
  await freezeWalletIfRecycled(client, user);
  await flagIfDeviceShared(client, user.id, deviceHash);
  const created = await client.query<{ id: string }>(
    'INSERT INTO devices (user_id, device_hash) VALUES ($1, $2) RETURNING id',
    [user.id, deviceHash],
  );
  return created.rows[0]!.id;
}

export function signIn(
  pool: pg.Pool,
  secrets: AuthSecrets,
  input: { phone: string; deviceId: string; ip?: string; integrity?: IntegrityResult },
): Promise<Tokens & { user: UserSummary }> {
  const deviceHash = keyedHash(secrets.phoneHashKey, 'device', input.deviceId);
  return withTransaction(pool, async (client) => {
    const user = await findOrCreateUser(client, secrets, input.phone);
    if (user.status === 'banned') {
      throw new AuthError('banned', 403);
    }
    const deviceId = await recordDevice(client, user, deviceHash);
    const integrity = input.integrity ?? { verdict: 'not_available', reasons: [] };
    await client.query('UPDATE devices SET integrity_verdict = $2 WHERE id = $1', [deviceId, integrity.verdict]);
    // Only a real failed check counts; "not available" (no Google library yet) never does.
    if (integrity.verdict === 'failed') {
      await raiseFlag(client, {
        userId: user.id,
        signal: 'integrity_failed',
        reasons: [`The device integrity check failed${integrity.reasons.length ? `: ${integrity.reasons.join(', ')}` : ''}.`],
      });
    }
    // Fair-play checks (M6): flags for a person to review; sign-in always goes on.
    const checks = (await configForUser(client, user.id)).risk.accounts;
    await checkDeviceFarm(client, deviceHash, checks);
    const seen = await recordNetwork(client, secrets.phoneHashKey, { userId: user.id, ip: input.ip, event: user.created ? 'sign_up' : 'sign_in' });
    if (seen) await checkNetwork(client, { userId: user.id, ...seen, event: user.created ? 'sign_up' : 'sign_in' });
    const tokens = await createSession(client, secrets.jwtSecret, user.id, deviceId);
    return { ...tokens, user: await readUserSummary(client, user.id) };
  });
}

/**
 * Birth month and year can be set once. Below the country's minimum age
 * (`min_age`, 18 in Nigeria for v1), nothing is stored and the account made
 * at the code step is anonymised at once: under the NDPA a child's data needs
 * verified parent consent, so none is kept. The refusal is sent after that
 * clean-up is saved.
 */
export async function setAge(
  pool: pg.Pool,
  input: { userId: string; birthYear: number; birthMonth: number; today?: Date },
): Promise<UserSummary> {
  const today = input.today ?? new Date();
  if (!isValidBirthDate(input.birthYear, input.birthMonth, today)) {
    throw new AuthError('invalid_birth_date', 400);
  }
  const outcome = await withTransaction(pool, async (client) => {
    const user = await client.query<{ country: string; birth_year: number | null; status: string }>(
      'SELECT country, birth_year, status FROM users WHERE id = $1 FOR UPDATE',
      [input.userId],
    );
    const row = user.rows[0]!;
    // A closed account (deleted, or refused as under age) can't be reused with
    // an access token that has not expired yet.
    if (row.status === 'deleted') throw new AuthError('unauthorized', 401);
    if (row.birth_year !== null) {
      throw new AuthError('age_already_set', 409);
    }
    const minAge = (await getLiveConfig(client, row.country))?.config.min_age ?? null;
    if (minAge !== null && !hasReachedAge(input.birthYear, input.birthMonth, minAge, today)) {
      await removeUnderAgeAccount(client, input.userId, minAge);
      return null;
    }
    await client.query(
      'UPDATE users SET birth_year = $2, birth_month = $3, adult_from = $4 WHERE id = $1',
      [
        input.userId,
        input.birthYear,
        input.birthMonth,
        ageReachedOn(input.birthYear, input.birthMonth, ADULT_AGE),
      ],
    );
    return readUserSummary(client, input.userId);
  });
  if (!outcome) throw new AuthError('below_min_age', 403);
  return outcome;
}

/** Clears the phone number, ends the sessions and closes the account; audited without the birth date. */
async function removeUnderAgeAccount(client: pg.PoolClient, userId: string, minAge: number): Promise<void> {
  await client.query(
    `UPDATE users SET phone_encrypted = NULL, phone_hash = NULL, phone_last4 = NULL, display_name = NULL, status = 'deleted'
     WHERE id = $1`,
    [userId],
  );
  await client.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
  await writeAudit(client, { actor: `user:${userId}`, action: 'below_min_age', entity: 'user', entityId: userId, after: { min_age: minAge } });
}

export async function recordConsents(
  pool: pg.Pool,
  userId: string,
  consents: { document: string; version: string }[],
): Promise<void> {
  for (const consent of consents) {
    await pool.query(
      `INSERT INTO user_consents (user_id, document, version) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [userId, consent.document, consent.version],
    );
  }
}

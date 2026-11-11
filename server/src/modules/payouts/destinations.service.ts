import { checkPayoutClaimedByMany } from '../risk/account-checks.js';
import { configForUser } from '../config/config.service.js';
import { raiseFlag } from '../risk/risk.service.js';
import { playerBanks, type BankDirectory } from './banks.js';
import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import { decryptPhone, decryptText, encryptText, keyedHash } from '../auth/phone.js';
import type { PayoutProvider } from '../../providers/payout/payout.provider.js';
import { namesMatch } from './name-match.js';

// Where payouts go (B8). Bank accounts are checked with the bank and must match
// the player's legal name; airtime only ever goes to the verified sign-up phone.

export interface DestinationKeys {
  /** Encrypts account numbers and legal names (PAYOUT_ENCRYPTION_KEY). */
  payoutKey: Buffer;
  /** Decrypts the verified sign-up phone. */
  phoneKey: Buffer;
  /** Cached bank lists; without one, the provider is asked each time. */
  banks?: BankDirectory;
}

const UNIQUE_VIOLATION = '23505';

export interface DestinationView {
  id: string;
  method: 'bank' | 'airtime';
  bank_name: string | null;
  account_last4: string | null;
  resolved_name: string | null;
  status: string;
}

export async function listDestinations(db: pg.Pool | pg.PoolClient, userId: string): Promise<DestinationView[]> {
  const result = await db.query<DestinationView>(
    `SELECT id, method, bank_name, account_last4, resolved_name, status FROM payout_destinations
     WHERE user_id = $1 AND status = 'verified' ORDER BY created_at`,
    [userId],
  );
  return result.rows;
}

export async function legalNameOf(db: pg.Pool | pg.PoolClient, key: Buffer, userId: string): Promise<string | null> {
  const result = await db.query<{ legal_name: string | null }>(
    'SELECT legal_name FROM user_identity WHERE user_id = $1',
    [userId],
  );
  const stored = result.rows[0]?.legal_name;
  return stored ? decryptText(key, stored) : null;
}

async function flagShared(client: pg.PoolClient, userId: string, method: string, detailsHash: string): Promise<void> {
  await raiseFlag(client, {
    userId,
    signal: 'shared_payout_destination',
    reasons: [`Tried to add a ${method === 'bank' ? 'bank' : 'payout'} account that another player already uses.`],
    // A short prefix of the keyed hash links tries for the same account, never the number.
    details: { method, destination: detailsHash.slice(0, 16) },
  });
}

/** Adds a bank account after the bank confirms it and the names match. */
export async function addBankDestination(
  pool: pg.Pool,
  provider: PayoutProvider,
  keys: DestinationKeys,
  input: { userId: string; bankCode: string; accountNumber: string; legalName?: string },
) {
  if (!/^\d{10}$/.test(input.accountNumber)) throw new AuthError('invalid_account_number', 400);
  const raw = keys.banks ? await keys.banks.raw(provider) : await provider.listBanks();
  // Only codes in the list players see: hidden wallet codes and replaced duplicates are refused.
  const bank = playerBanks(raw).find((b) => b.code === input.bankCode);
  if (!bank) throw new AuthError('unknown_bank', 400);
  // The legal name is asked for once, at the first bank withdrawal (S12).
  const legalName = (await legalNameOf(pool, keys.payoutKey, input.userId)) ?? input.legalName?.trim();
  if (!legalName || legalName.length < 3) throw new AuthError('legal_name_required', 400);
  const resolved = await provider.resolveAccount(input.bankCode, input.accountNumber);
  if (!resolved) throw new AuthError('account_not_found', 400);
  if (!namesMatch(legalName, resolved)) throw new AuthError('name_mismatch', 400);

  const hash = keyedHash(keys.payoutKey, 'destination', `bank:${input.bankCode}:${input.accountNumber}`);
  const owner = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM payout_destinations WHERE details_hash = $1 AND status <> 'removed'`,
    [hash],
  );
  const holder = owner.rows[0]?.user_id;
  if (holder === input.userId) throw new AuthError('already_added', 409);
  if (holder) {
    // Another player already uses this account (one account per destination).
    await withTransaction(pool, async (client) => {
      await flagShared(client, input.userId, 'bank', hash);
      await checkPayoutClaimedByMany(client, holder, hash, (await configForUser(client, holder)).risk.accounts);
    });
    throw new AuthError('destination_in_use', 409);
  }

  return withTransaction(pool, async (client) => {
    await client.query(
      `INSERT INTO user_identity (user_id, legal_name) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
      [input.userId, encryptText(keys.payoutKey, legalName)],
    );
    try {
      const result = await client.query<{ id: string }>(
        `INSERT INTO payout_destinations
           (user_id, method, bank_code, bank_name, account_number, account_last4, details_hash,
            resolved_name, name_match, verified_at)
         VALUES ($1, 'bank', $2, $3, $4, $5, $6, $7, true, now()) RETURNING id`,
        [
          input.userId,
          input.bankCode,
          bank.name,
          encryptText(keys.payoutKey, input.accountNumber),
          input.accountNumber.slice(-4),
          hash,
          resolved,
        ],
      );
      return {
        id: result.rows[0]!.id,
        method: 'bank',
        bank_name: bank.name,
        account_last4: input.accountNumber.slice(-4),
        resolved_name: resolved,
      };
    } catch (error) {
      // Lost a race with another player adding the same account at the same moment.
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) throw new AuthError('destination_in_use', 409);
      throw error;
    }
  });
}

/** Airtime goes only to the verified sign-up phone, with no name match. */
export async function airtimeDestination(pool: pg.Pool, keys: DestinationKeys, userId: string) {
  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM payout_destinations WHERE user_id = $1 AND method = 'airtime' AND status = 'verified'`,
    [userId],
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const user = await pool.query<{ phone_encrypted: string | null }>('SELECT phone_encrypted FROM users WHERE id = $1', [
    userId,
  ]);
  const stored = user.rows[0]?.phone_encrypted;
  if (!stored) throw new AuthError('no_verified_phone', 409);
  const phone = decryptPhone(keys.phoneKey, stored);
  return withTransaction(pool, async (client) => {
    try {
      const result = await client.query<{ id: string }>(
        `INSERT INTO payout_destinations (user_id, method, account_last4, details_hash, verified_at)
         VALUES ($1, 'airtime', $2, $3, now()) RETURNING id`,
        [userId, phone.slice(-4), keyedHash(keys.payoutKey, 'destination', `airtime:${phone}`)],
      );
      return result.rows[0]!.id;
    } catch (error) {
      if ((error as { code?: string }).code !== UNIQUE_VIOLATION) throw error;
      throw new AuthError('destination_in_use', 409);
    }
  });
}

/** The full details, for sending only. */
export async function destinationDetails(db: pg.PoolClient | pg.Pool, keys: DestinationKeys, destinationId: string) {
  const result = await db.query<{
    user_id: string;
    method: 'bank' | 'airtime';
    bank_code: string | null;
    account_number: string | null;
  }>('SELECT user_id, method, bank_code, account_number FROM payout_destinations WHERE id = $1', [destinationId]);
  const row = result.rows[0]!;
  if (row.method === 'bank') {
    return { method: 'bank' as const, bankCode: row.bank_code!, accountNumber: decryptText(keys.payoutKey, row.account_number!) };
  }
  const user = await db.query<{ phone_encrypted: string }>('SELECT phone_encrypted FROM users WHERE id = $1', [row.user_id]);
  return { method: 'airtime' as const, phone: decryptPhone(keys.phoneKey, user.rows[0]!.phone_encrypted) };
}

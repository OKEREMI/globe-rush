import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto';

/**
 * AdMob server-side verification (SSV).
 * https://developers.google.com/admob/android/ssv
 *
 * AdMob calls our URL with query parameters, ending in `signature` and
 * `key_id`. The signed message is the raw query string up to `&signature=`.
 * The signature is ECDSA P-256 / SHA-256, DER-encoded, in base64url.
 */

export const ADMOB_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

export interface SsvParams {
  adNetwork: string | null;
  adUnit: string | null;
  customData: string | null;
  rewardAmount: string | null;
  rewardItem: string | null;
  timestampMs: number | null;
  transactionId: string | null;
  userId: string | null;
  signature: string | null;
  keyId: string | null;
}

export class KeysUnavailableError extends Error {}

/** Splits the raw query into the signed message and the parameters. */
export function parseSsvQuery(rawQuery: string): { message: string | null; params: SsvParams } {
  const query = new URLSearchParams(rawQuery);
  const signatureAt = rawQuery.indexOf('&signature=');
  const timestamp = Number(query.get('timestamp'));
  return {
    message: signatureAt > 0 ? rawQuery.slice(0, signatureAt) : null,
    params: {
      adNetwork: query.get('ad_network'),
      adUnit: query.get('ad_unit'),
      customData: query.get('custom_data'),
      rewardAmount: query.get('reward_amount'),
      rewardItem: query.get('reward_item'),
      timestampMs: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null,
      transactionId: query.get('transaction_id'),
      userId: query.get('user_id'),
      signature: query.get('signature'),
      keyId: query.get('key_id'),
    },
  };
}

export function verifySignature(message: string, signature: string, key: KeyObject): boolean {
  try {
    return verify('sha256', Buffer.from(message), { key, dsaEncoding: 'der' }, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}

type KeyFetcher = () => Promise<{ keyId: string; pem: string }[]>;

/** Downloads Google's published keys. */
export const fetchAdmobKeys: KeyFetcher = async () => {
  const response = await fetch(ADMOB_KEYS_URL, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`AdMob keys answered ${response.status}`);
  const body = (await response.json()) as { keys?: { keyId: number | string; pem: string }[] };
  return (body.keys ?? []).map((key) => ({ keyId: String(key.keyId), pem: key.pem }));
};

/**
 * Caches Google's keys for a day. An unknown key id triggers one refetch,
 * at most once a minute, so random key ids can't make us hammer Google.
 */
export class AdmobKeyStore {
  private keys = new Map<string, KeyObject>();
  private fetchedAt = Number.NEGATIVE_INFINITY;
  private lastAttempt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly fetcher: KeyFetcher,
    private readonly extraKeys: Map<string, KeyObject> = new Map(),
    private readonly ttlMs = 24 * 3600 * 1000,
    private readonly minRefetchMs = 60 * 1000,
  ) {}

  async get(keyId: string, nowMs = Date.now()): Promise<KeyObject | null> {
    const extra = this.extraKeys.get(keyId);
    if (extra) return extra;
    const stale = nowMs - this.fetchedAt > this.ttlMs;
    if (stale || (!this.keys.has(keyId) && nowMs - this.lastAttempt > this.minRefetchMs)) {
      await this.refresh(nowMs, stale);
    }
    return this.keys.get(keyId) ?? null;
  }

  private async refresh(nowMs: number, mustSucceed: boolean): Promise<void> {
    this.lastAttempt = nowMs;
    try {
      const fetched = await this.fetcher();
      this.keys = new Map(fetched.map((key) => [key.keyId, createPublicKey(key.pem)]));
      this.fetchedAt = nowMs;
    } catch (error) {
      // With no usable keys we can't decide, so AdMob should retry later.
      if (mustSucceed && this.keys.size === 0) {
        throw new KeysUnavailableError(String(error));
      }
    }
  }
}

/**
 * Development only: a local key pair standing in for Google's, so simulated
 * callbacks go through exactly the same checks. Refused in production.
 */
export class DevSsvSigner {
  readonly publicKey: KeyObject;
  private readonly privateKey: KeyObject;

  constructor(
    readonly keyId: string,
    privatePem: string,
  ) {
    this.privateKey = createPrivateKey(privatePem);
    this.publicKey = createPublicKey(this.privateKey);
  }

  /** Builds a query string in AdMob's format, signed like AdMob signs it. */
  signedQuery(params: Record<string, string>): string {
    const ordered = [
      'ad_network',
      'ad_unit',
      'custom_data',
      'reward_amount',
      'reward_item',
      'timestamp',
      'transaction_id',
      'user_id',
    ];
    const message = ordered
      .filter((key) => params[key] !== undefined)
      .map((key) => `${key}=${encodeURIComponent(params[key]!)}`)
      .join('&');
    const signature = sign('sha256', Buffer.from(message), { key: this.privateKey, dsaEncoding: 'der' });
    return `${message}&signature=${signature.toString('base64url')}&key_id=${this.keyId}`;
  }
}

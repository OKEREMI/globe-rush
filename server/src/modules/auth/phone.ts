import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

const NIGERIAN_MOBILE = /^\+234[789][01]\d{8}$/;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Returns the +234 form, or null if this is not a Nigerian mobile number. */
export function normalizeNigerianPhone(input: string): string | null {
  const compact = input.replace(/[\s-]/g, '');
  const international = compact
    .replace(/^0/, '+234')
    .replace(/^234/, '+234')
    .replace(/^([789][01]\d{8})$/, '+234$1');
  return NIGERIAN_MOBILE.test(international) ? international : null;
}

/** Keyed hash, so numbers can be matched without being readable. */
export function keyedHash(key: Buffer, purpose: string, value: string): string {
  return createHmac('sha256', key).update(`${purpose}:${value}`).digest('base64url');
}

/** AES-256-GCM for any short secret text (phones, account numbers, names). */
export function encryptText(key: Buffer, text: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

export function decryptText(key: Buffer, stored: string): string {
  return decryptPhone(key, stored);
}

export function encryptPhone(key: Buffer, phone: string): string {
  return encryptText(key, phone);
}

export function decryptPhone(key: Buffer, stored: string): string {
  const data = Buffer.from(stored, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, IV_BYTES));
  decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  const body = data.subarray(IV_BYTES + TAG_BYTES);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}

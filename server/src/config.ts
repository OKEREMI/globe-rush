import type { InfobipSettings } from './providers/sms/infobip.provider.js';

export interface Config {
  appEnv: string;
  host: string;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  jwtSecret: Uint8Array;
  phoneEncryptionKey: Buffer;
  phoneHashKey: Buffer;
  /** Encrypts staff authenticator secrets. */
  staffSecretKey: Buffer;
  /** Encrypts bank account numbers and legal names. */
  payoutEncryptionKey: Buffer;
  /** Flutterwave sandbox; payouts use the mock provider when unset. */
  flutterwave?: { secretKey: string; secretHash: string };
  smsProvider: 'dev' | 'infobip';
  /** Login codes by WhatsApp, then SMS (SMS_PROVIDER=infobip). */
  infobip?: InfobipSettings;
  /**
   * Which proxies may tell us the player's address (X-Forwarded-For).
   * TRUST_PROXY: comma-separated addresses or ranges, e.g. the Docker network
   * Caddy runs on; default only this machine (loopback).
   */
  trustProxy: string | string[];
  /** Our AdMob ad unit ids; empty means accept any (development only). */
  admobAdUnitIds: string[];
  /** Development only: PEM private key for simulated AdMob callbacks. */
  admobSsvDevKey?: { keyId: string; privatePem: string };
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parsePort(raw: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a whole number from 1 to 65535, got: ${raw}`);
  }
  return port;
}

function base64Key(env: Env, name: string): Buffer {
  const key = Buffer.from(required(env, name), 'base64');
  if (key.length !== 32) {
    throw new Error(`${name} must be 32 bytes in base64 (openssl rand -base64 32)`);
  }
  return key;
}

export function parseSmsProvider(env: Env, appEnv: string): Pick<Config, 'smsProvider' | 'infobip'> {
  const provider = required(env, 'SMS_PROVIDER');
  if (provider === 'dev') {
    if (appEnv === 'production') {
      throw new Error('The dev SMS provider prints codes in the log and cannot run in production');
    }
    return { smsProvider: 'dev' };
  }
  if (provider !== 'infobip') {
    throw new Error(`SMS_PROVIDER must be "dev" or "infobip", got "${provider}"`);
  }
  return { smsProvider: 'infobip', infobip: parseInfobip(env) };
}

/** Infobip settings from server/.env; the values are never printed, only which one is wrong. */
function parseInfobip(env: Env): InfobipSettings {
  const baseUrl = required(env, 'INFOBIP_BASE_URL').replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.api\.infobip\.com$/.test(baseUrl)) {
    throw new Error('INFOBIP_BASE_URL must look like https://<your-account>.api.infobip.com');
  }
  const smsSender = required(env, 'INFOBIP_SMS_SENDER');
  if (!/^[A-Za-z0-9 ]{1,11}$|^[0-9]{3,15}$/.test(smsSender)) {
    throw new Error('INFOBIP_SMS_SENDER must be up to 11 letters or digits (the registered sender id)');
  }
  const sender = env.INFOBIP_WHATSAPP_SENDER;
  const template = env.INFOBIP_WHATSAPP_TEMPLATE;
  if (Boolean(sender) !== Boolean(template)) {
    throw new Error('Set both INFOBIP_WHATSAPP_SENDER and INFOBIP_WHATSAPP_TEMPLATE, or neither (SMS only)');
  }
  if (sender && !/^[0-9]{8,15}$/.test(sender)) {
    throw new Error('INFOBIP_WHATSAPP_SENDER must be the WhatsApp number in international form without "+"');
  }
  return {
    baseUrl,
    apiKey: required(env, 'INFOBIP_API_KEY'),
    smsSender,
    whatsapp: sender && template ? { sender, template, language: env.INFOBIP_WHATSAPP_LANGUAGE || 'en' } : undefined,
  };
}

export function parseAdmob(env: Env, appEnv: string): Pick<Config, 'admobAdUnitIds' | 'admobSsvDevKey'> {
  const admobAdUnitIds = (env.ADMOB_AD_UNIT_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const devKey = env.ADMOB_SSV_DEV_KEY;
  if (appEnv === 'production') {
    if (devKey) throw new Error('ADMOB_SSV_DEV_KEY is for development only and cannot run in production');
    if (admobAdUnitIds.length === 0) throw new Error('ADMOB_AD_UNIT_IDS is required in production');
  }
  return {
    admobAdUnitIds,
    admobSsvDevKey: devKey
      ? {
          keyId: env.ADMOB_SSV_DEV_KEY_ID || 'dev-1',
          privatePem: Buffer.from(devKey, 'base64').toString('utf8'),
        }
      : undefined,
  };
}

/** Flutterwave keys; in production they are required, so payouts never fall back to the mock provider. */
function parseFlutterwave(env: Env, appEnv: string): Config['flutterwave'] {
  if (env.FLW_SECRET_KEY && env.FLW_SECRET_HASH) return { secretKey: env.FLW_SECRET_KEY, secretHash: env.FLW_SECRET_HASH };
  if (appEnv === 'production') throw new Error('FLW_SECRET_KEY and FLW_SECRET_HASH are required in production (no mock payouts)');
  return undefined;
}

export function parseTrustProxy(env: Env): string | string[] {
  const list = (env.TRUST_PROXY ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  if (list.length === 0) return 'loopback';
  for (const entry of list) {
    if (!/^(loopback|[0-9a-f.:]+(\/\d{1,3})?)$/i.test(entry)) throw new Error(`TRUST_PROXY has an entry that is not an address or range: ${entry}`);
  }
  return list;
}

export function loadConfig(env: Env = process.env): Config {
  const appEnv = env.APP_ENV ?? 'development';
  return {
    appEnv,
    host: env.HOST ?? '127.0.0.1',
    port: parsePort(env.PORT ?? '3000'),
    databaseUrl: required(env, 'DATABASE_URL'),
    redisUrl: required(env, 'REDIS_URL'),
    jwtSecret: base64Key(env, 'JWT_SECRET'),
    phoneEncryptionKey: base64Key(env, 'PHONE_ENCRYPTION_KEY'),
    phoneHashKey: base64Key(env, 'PHONE_HASH_KEY'),
    staffSecretKey: base64Key(env, 'STAFF_SECRET_KEY'),
    payoutEncryptionKey: base64Key(env, 'PAYOUT_ENCRYPTION_KEY'),
    flutterwave: parseFlutterwave(env, appEnv),
    trustProxy: parseTrustProxy(env),
    ...parseSmsProvider(env, appEnv),
    ...parseAdmob(env, appEnv),
  };
}

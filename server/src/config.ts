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
  smsProvider: 'dev';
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

function parseSmsProvider(env: Env, appEnv: string): 'dev' {
  const provider = required(env, 'SMS_PROVIDER');
  if (provider !== 'dev') {
    throw new Error(`SMS_PROVIDER "${provider}" is not available yet (TBD_SMS_PROVIDER)`);
  }
  if (appEnv === 'production') {
    throw new Error('The dev SMS provider prints codes in the log and cannot run in production');
  }
  return provider;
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
    flutterwave:
      env.FLW_SECRET_KEY && env.FLW_SECRET_HASH
        ? { secretKey: env.FLW_SECRET_KEY, secretHash: env.FLW_SECRET_HASH }
        : undefined,
    smsProvider: parseSmsProvider(env, appEnv),
    ...parseAdmob(env, appEnv),
  };
}

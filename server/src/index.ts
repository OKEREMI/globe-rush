import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createPostgres, pingPostgres } from './db/postgres.js';
import { createRedis, pingRedis } from './db/redis.js';
import { ensureDailyPuzzles } from './modules/puzzles/daily.service.js';
import { AdmobKeyStore, DevSsvSigner, fetchAdmobKeys } from './modules/ads/ssv.js';
import { DevSmsProvider } from './providers/sms/sms.provider.js';
import { InfobipSmsProvider } from './providers/sms/infobip.provider.js';
import { RedisLoginCodeBook, stagingLoginCodesEnabled } from './modules/staff/login-codes.js';
import { OTP_TTL_SECONDS } from './modules/auth/otp.service.js';
import { FlutterwaveProvider } from './providers/payout/flutterwave.provider.js';
import { MockPayoutProvider } from './providers/payout/mock.provider.js';
import type { PayoutProvider } from './providers/payout/payout.provider.js';
import { startJobs } from './jobs/jobs.js';
import { redisLimiter } from './modules/risk/rate-limit.js';
import { pruneNetwork } from './modules/risk/network.js';
import { getLiveConfig } from './modules/config/config.service.js';
import { decryptPhone } from './modules/auth/phone.js';
import { backfillPhoneLast4 } from './modules/staff/users.service.js';
import { reconcilePayouts, sendNextPayout } from './modules/payouts/withdrawals.service.js';
import { settleDuePools } from './modules/prizes/prizes.service.js';
import { payWaitingReferrals } from './modules/referrals/referrals.service.js';

const config = loadConfig();
const pool = createPostgres(config.databaseUrl);
const redis = createRedis(config.redisUrl);

const devSigner = config.admobSsvDevKey
  ? new DevSsvSigner(config.admobSsvDevKey.keyId, config.admobSsvDevKey.privatePem)
  : undefined;
const keyStore = new AdmobKeyStore(
  fetchAdmobKeys,
  devSigner ? new Map([[devSigner.keyId, devSigner.publicKey]]) : new Map(),
);

// Flutterwave sandbox when its keys are set. Without them, development uses
// the mock (never moves money) under the same name; production refuses.
if (!config.flutterwave && config.appEnv === 'production') {
  throw new Error('FLW_SECRET_KEY and FLW_SECRET_HASH are required in production');
}
const flutterwave: PayoutProvider = config.flutterwave
  ? new FlutterwaveProvider(config.flutterwave.secretKey, config.flutterwave.secretHash)
  : Object.assign(new MockPayoutProvider(), { name: 'flutterwave' });
if (!config.flutterwave) console.warn('[payouts] No Flutterwave keys: using the mock provider (no money moves).');
const payoutDeps = {
  payoutKey: config.payoutEncryptionKey,
  phoneKey: config.phoneEncryptionKey,
  providers: { flutterwave },
};

// Staging without an SMS provider: the console's "Login codes" page (never in production).
const loginCodes = stagingLoginCodesEnabled(config) ? new RedisLoginCodeBook(redis) : undefined;

const app = buildApp({
  // Every player request is checked against its session (decision S19).
  sessionPool: pool,
  trustProxy: config.trustProxy,
  limiter: redisLimiter(redis),
  logger: true,
  checks: {
    postgres: () => pingPostgres(pool),
    redis: () => pingRedis(redis),
  },
  config: { pool },
  admin: {
    pool,
    staffKey: config.staffSecretKey,
    secureCookies: config.appEnv !== 'development',
    phoneHashKey: config.phoneHashKey,
    uiDir: new URL('../../admin', import.meta.url).pathname,
    loginCodes,
  },
  rounds: { pool, redis, jwtSecret: config.jwtSecret, phoneEncryptionKey: config.phoneEncryptionKey },
  ads: {
    pool,
    jwtSecret: config.jwtSecret,
    ssv: {
      keyStore,
      adUnits: config.admobAdUnitIds.length ? new Set(config.admobAdUnitIds) : null,
    },
    devSigner,
  },
  sponsors: { pool, jwtSecret: config.jwtSecret },
  payouts: { pool, jwtSecret: config.jwtSecret, payouts: payoutDeps },
  prizes: { pool, jwtSecret: config.jwtSecret },
  referrals: { pool, jwtSecret: config.jwtSecret },
  account: { pool, jwtSecret: config.jwtSecret },
  auth: {
    pool,
    redis,
    // Infobip once its keys and sender id exist; until then codes go to the log.
    sms: config.infobip ? new InfobipSmsProvider(config.infobip) : new DevSmsProvider(console.info, loginCodes, OTP_TTL_SECONDS),
    // WhatsApp (up to 4 s) then SMS (up to 5 s) need longer than the dev log.
    smsTimeoutMs: config.infobip ? 10_000 : undefined,
    secrets: {
      jwtSecret: config.jwtSecret,
      phoneEncryptionKey: config.phoneEncryptionKey,
      phoneHashKey: config.phoneHashKey,
    },
  },
});

async function shutdown(): Promise<void> {
  await app.close();
  await pool.end();
  redis.disconnect();
}

process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

const HOUR_MS = 3600000;
await ensureDailyPuzzles(pool, Date.now());
setInterval(() => void ensureDailyPuzzles(pool, Date.now()), HOUR_MS).unref();

const jobs = await startJobs(config.databaseUrl, [
  {
    name: 'send-payouts',
    cron: '* * * * *',
    run: async () => {
      // Up to 20 a minute, one at a time.
      for (let i = 0; i < 20 && (await sendNextPayout(pool, payoutDeps)) !== null; i += 1);
    },
  },
  { name: 'reconcile-payouts', cron: '*/2 * * * *', run: async () => void (await reconcilePayouts(pool, payoutDeps)) },
  { name: 'settle-prize-pools', cron: '*/5 * * * *', run: async () => void (await settleDuePools(pool, Date.now())) },
  { name: 'pay-waiting-referrals', cron: '17 * * * *', run: async () => void (await payWaitingReferrals(pool, Date.now())) },
  // Network records (keyed hashes) are kept only for the configured days (90).
  {
    name: 'prune-network',
    cron: '23 3 * * *',
    run: async () => {
      const live = await getLiveConfig(pool, 'NG');
      await pruneNetwork(pool, live?.config.risk.accounts.network_retention_days ?? 90);
    },
  },
]);
process.once('SIGTERM', () => void jobs.stop());

// Players who joined before migration 0009 get their last 4 phone digits.
const backfill = await backfillPhoneLast4(pool, (stored) => decryptPhone(config.phoneEncryptionKey, stored));
if (backfill.filled) console.log(`[users] filled the last 4 phone digits for ${backfill.filled} player(s)`);
if (backfill.skipped) console.error(`[users] could not read the phone of ${backfill.skipped} player(s); their last 4 digits stay empty`);

await app.listen({ host: config.host, port: config.port });

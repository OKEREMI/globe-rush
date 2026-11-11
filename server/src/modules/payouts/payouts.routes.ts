import { enforceLimit } from '../risk/rate-limit.js';
import { listSchema } from '../staff/listing.js';
import { listWithdrawalsPaged, WITHDRAWAL_SORTABLE, type WithdrawalListQuery } from './withdrawals.service.js';
import { BankDirectory, playerBanks } from './banks.js';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { authenticatedUserId } from '../auth/auth.routes.js';
import { AuthError } from '../auth/auth.errors.js';
import { configForUser } from '../config/config.service.js';
import type { StaffGuard } from '../staff/staff.routes.js';
import { NotAvailableIdentityProvider } from '../../providers/identity/identity.provider.js';
import { checkIdentity, identityStatus } from './identity.service.js';
import { addBankDestination, airtimeDestination, legalNameOf, listDestinations } from './destinations.service.js';
import { financeSummary, recordAdIncome,
  editAdIncome, recordSponsorPayment } from './finance.service.js';
import {
  handlePayoutWebhook,
  listWithdrawals,
  providerFor,
  requestWithdrawal,
  reviewWithdrawal,
  withdrawalForUser,
  type PayoutDeps,
  type WithdrawalStatus,
} from './withdrawals.service.js';

export interface PayoutRouteDeps {
  pool: pg.Pool;
  jwtSecret: Uint8Array;
  payouts: PayoutDeps;
  guard?: StaffGuard;
  now?: () => number;
}

const uuid = { type: 'string', format: 'uuid' } as const;

export function registerPayoutRoutes(app: FastifyInstance, deps: PayoutRouteDeps): void {
  const { pool, jwtSecret } = deps;
  const now = deps.now ?? Date.now;
  const bankDirectory = (deps.payouts.banks ??= new BankDirectory(now));

  // Every bank Flutterwave supports for Nigeria, tidied, the most-used first.
  // `logos` says whether the app may show bank logos (flag bank_logos, off
  // until the lawyer approves); otherwise it shows initials.
  app.get('/v1/banks', async (request) => {
    const userId = await authenticatedUserId(request, jwtSecret);
    const config = await configForUser(pool, userId);
    const provider = providerFor(deps.payouts, config, 'bank');
    return { banks: playerBanks(await bankDirectory.raw(provider)), logos: config.flags.bank_logos === true };
  });

  app.get('/v1/payout-destinations', async (request) => {
    const userId = await authenticatedUserId(request, jwtSecret);
    return {
      destinations: await listDestinations(pool, userId),
      has_legal_name: (await legalNameOf(pool, deps.payouts.payoutKey, userId)) !== null,
    };
  });

  app.post<{ Body: { method: 'bank' | 'airtime'; bank_code?: string; account_number?: string; legal_name?: string } }>(
    '/v1/payout-destinations',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['method'],
          properties: {
            method: { type: 'string', enum: ['bank', 'airtime'] },
            bank_code: { type: 'string', pattern: '^[0-9A-Za-z]{2,10}$' },
            account_number: { type: 'string', pattern: '^[0-9]{10}$' },
            legal_name: { type: 'string', minLength: 3, maxLength: 120 },
          },
        },
      },
    },
    async (request) => {
      const userId = await authenticatedUserId(request, jwtSecret);
      const body = request.body;
      if (body.method === 'airtime') {
        // Airtime only ever goes to the verified sign-up phone: no number is accepted.
        if (body.account_number || body.bank_code) throw new AuthError('airtime_uses_signup_phone', 400);
        return { id: await airtimeDestination(pool, deps.payouts, userId), method: 'airtime' };
      }
      if (!body.bank_code || !body.account_number) throw new AuthError('bank_details_required', 400);
      const config = await configForUser(pool, userId);
      // Each bank check asks Flutterwave for the account name: a few an hour is plenty.
      await enforceLimit(request, { name: 'payout-check', subject: userId, max: config.rate_limits.payout_checks_per_hour, windowSeconds: 3600 });
      const provider = providerFor(deps.payouts, config, 'bank');
      return addBankDestination(pool, provider, deps.payouts, {
        userId,
        bankCode: body.bank_code,
        accountNumber: body.account_number,
        legalName: body.legal_name,
      });
    },
  );

  // Verify identity (screen 18). Until a provider is chosen, "available" is
  // false and a check answers 503 identity_unavailable.
  const identity = deps.payouts.identity ?? new NotAvailableIdentityProvider();

  app.get('/v1/identity', async (request) => {
    const userId = await authenticatedUserId(request, jwtSecret);
    return identityStatus(pool, identity, userId);
  });

  app.post<{ Body: { id_type: 'bvn' | 'nin'; id_number: string } }>(
    '/v1/identity/check',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['id_type', 'id_number'],
          properties: {
            id_type: { type: 'string', enum: ['bvn', 'nin'] },
            // BVN and NIN are both 11 digits.
            id_number: { type: 'string', pattern: '^[0-9]{11}$' },
          },
        },
      },
    },
    async (request) => {
      const userId = await authenticatedUserId(request, jwtSecret);
      const config = await configForUser(pool, userId);
      await enforceLimit(request, { name: 'identity-check', subject: userId, max: config.rate_limits.payout_checks_per_hour, windowSeconds: 3600 });
      return checkIdentity(pool, { provider: identity, payoutKey: deps.payouts.payoutKey }, {
        userId,
        idType: request.body.id_type,
        idNumber: request.body.id_number,
        nowMs: now(),
      });
    },
  );

  app.post<{ Body: { idempotency_key: string; destination_id: string; amount_rp: number } }>(
    '/v1/withdrawals',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['idempotency_key', 'destination_id', 'amount_rp'],
          properties: {
            idempotency_key: { type: 'string', minLength: 8, maxLength: 64 },
            destination_id: uuid,
            amount_rp: { type: 'integer', minimum: 1 },
          },
        },
      },
    },
    async (request) => {
      const userId = await authenticatedUserId(request, jwtSecret);
      const limits = (await configForUser(pool, userId)).rate_limits;
      await enforceLimit(request, { name: 'withdrawal', subject: userId, max: limits.withdrawals_per_hour, windowSeconds: 3600 });
      return requestWithdrawal(pool, deps.payouts, {
        userId,
        idempotencyKey: request.body.idempotency_key,
        destinationId: request.body.destination_id,
        amountRp: request.body.amount_rp,
        nowMs: now(),
      });
    },
  );

  app.get<{ Params: { id: string } }>(
    '/v1/withdrawals/:id',
    { schema: { params: { type: 'object', properties: { id: uuid } } } },
    async (request) => withdrawalForUser(pool, await authenticatedUserId(request, jwtSecret), request.params.id),
  );

  // Flutterwave webhook. Always 200 once logged, so it isn't retried forever;
  // the status is confirmed by asking Flutterwave, never taken from the body.
  app.post<{ Params: { provider: string } }>('/v1/callbacks/payouts/:provider', async (request) => {
    const result = await handlePayoutWebhook(pool, deps.payouts, {
      providerName: request.params.provider,
      headers: request.headers,
      body: request.body,
    });
    return { outcome: result.outcome };
  });

  const guard = deps.guard;
  if (!guard) return;

  app.get<{ Querystring: WithdrawalListQuery }>(
    '/admin/withdrawals',
    {
      preHandler: guard('viewer'),
      schema: {
        querystring: listSchema(WITHDRAWAL_SORTABLE, {
          status: { type: 'string', enum: ['in_review', 'held', 'approved', 'sending', 'sent', 'paid', 'failed', 'rejected', 'cancelled'] },
          method: { type: 'string', enum: ['bank', 'airtime'] },
        }),
      },
    },
    (request) => listWithdrawalsPaged(pool, request.query),
  );

  app.post<{ Params: { id: string }; Body: { action: 'approve' | 'reject' | 'hold'; reason?: string } }>(
    '/admin/withdrawals/:id/review',
    {
      preHandler: guard('reviewer'),
      schema: {
        params: { type: 'object', properties: { id: uuid } },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['action'],
          properties: {
            action: { type: 'string', enum: ['approve', 'reject', 'hold'] },
            reason: { type: 'string', minLength: 3, maxLength: 300 },
          },
        },
      },
    },
    (request) =>
      reviewWithdrawal(pool, {
        id: request.params.id,
        action: request.body.action,
        reason: request.body.reason,
        staff: request.staff!,
        nowMs: now(),
      }),
  );

  app.get('/admin/payouts/status', { preHandler: guard('viewer') }, async () => {
    const counts = await pool.query(`SELECT status, count(*)::int AS n FROM withdrawals GROUP BY status`);
    const lastWebhook = await pool.query(
      `SELECT provider, MAX(received_at) AS last, count(*)::int AS total FROM callback_log
       WHERE provider <> 'admob' GROUP BY provider`,
    );
    return {
      providers: Object.values(deps.payouts.providers).map((p) => ({ name: p.name, kind: p.constructor.name })),
      withdrawals: Object.fromEntries(counts.rows.map((row) => [row.status, row.n])),
      webhooks: lastWebhook.rows,
    };
  });

  app.get<{ Querystring: { country?: string; from?: string; to?: string } }>(
    '/admin/finance',
    {
      preHandler: guard('viewer'),
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            country: { type: 'string', pattern: '^[A-Z]{2}$' },
            from: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
            to: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
          },
        },
      },
    },
    (request) => financeSummary(pool, request.query.country ?? 'NG', now(), { from: request.query.from, to: request.query.to }),
  );

  app.post<{ Body: { day: string; network: string; country: string; amount_usd_micros: number; usd_to_kobo: number } }>(
    '/admin/finance/ad-income',
    {
      preHandler: guard('admin'),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['day', 'network', 'country', 'amount_usd_micros', 'usd_to_kobo'],
          properties: {
            day: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
            network: { type: 'string', enum: ['admob'] },
            country: { type: 'string', pattern: '^[A-Z]{2}$' },
            amount_usd_micros: { type: 'integer', minimum: 0 },
            usd_to_kobo: { type: 'integer', minimum: 1 },
          },
        },
      },
    },
    (request) =>
      recordAdIncome(pool, {
        day: request.body.day,
        network: request.body.network,
        country: request.body.country,
        usdMicros: request.body.amount_usd_micros,
        usdToKobo: request.body.usd_to_kobo,
        staff: request.staff!,
      }),
  );

  app.post<{
    Params: { day: string };
    Body: { network: string; country: string; amount_usd_micros: number; usd_to_kobo: number; reason: string };
  }>(
    '/admin/finance/ad-income/:day/edit',
    {
      preHandler: guard('admin'),
      schema: {
        params: { type: 'object', properties: { day: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' } } },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['network', 'country', 'amount_usd_micros', 'usd_to_kobo', 'reason'],
          properties: {
            network: { type: 'string', enum: ['admob'] },
            country: { type: 'string', pattern: '^[A-Z]{2}$' },
            amount_usd_micros: { type: 'integer', minimum: 0 },
            usd_to_kobo: { type: 'integer', minimum: 1 },
            reason: { type: 'string', minLength: 5, maxLength: 300 },
          },
        },
      },
    },
    (request) =>
      editAdIncome(pool, {
        day: request.params.day,
        network: request.body.network,
        country: request.body.country,
        usdMicros: request.body.amount_usd_micros,
        usdToKobo: request.body.usd_to_kobo,
        reason: request.body.reason,
        staff: request.staff!,
      }),
  );

  app.post<{ Body: { sponsor_id: string; amount_kobo: number; received_on: string; reference: string } }>(
    '/admin/finance/sponsor-payments',
    {
      preHandler: guard('admin'),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['sponsor_id', 'amount_kobo', 'received_on', 'reference'],
          properties: {
            sponsor_id: uuid,
            amount_kobo: { type: 'integer', minimum: 1 },
            received_on: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
            reference: { type: 'string', minLength: 1, maxLength: 120 },
          },
        },
      },
    },
    (request) =>
      recordSponsorPayment(pool, {
        sponsorId: request.body.sponsor_id,
        amountKobo: request.body.amount_kobo,
        receivedOn: request.body.received_on,
        reference: request.body.reference,
        staff: request.staff!,
      }),
  );
}

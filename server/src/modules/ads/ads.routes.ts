import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { authenticatedSession, authenticatedUserId } from '../auth/auth.routes.js';
import { AuthError } from '../auth/auth.errors.js';
import {
  handleAdmobCallback,
  INVENTORY_REWARDS,
  issueRewardToken,
  listBoosts,
  tokenStatus,
  type InventoryReward,
  type SsvDeps,
} from './ads.service.js';
import { continueOffer, continueRound } from './continue.service.js';
import type { DevSsvSigner } from './ssv.js';
import { useStreakSave } from './streak-save.js';
import { configForUser } from '../config/config.service.js';

export interface AdsRouteDeps {
  pool: pg.Pool;
  jwtSecret: Uint8Array;
  ssv: SsvDeps;
  /** Development only: signs simulated AdMob callbacks. Never set in production. */
  devSigner?: DevSsvSigner;
  now?: () => number;
}

export const DEV_AD_UNIT = 'dev-simulated-unit';

export function registerAdsRoutes(app: FastifyInstance, deps: AdsRouteDeps): void {
  const { pool, jwtSecret } = deps;
  const now = deps.now ?? Date.now;

  app.post<{ Body: { reward: InventoryReward } }>(
    '/v1/ads/reward-token',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['reward'],
          properties: { reward: { type: 'string', enum: INVENTORY_REWARDS } },
        },
      },
    },
    async (request) => {
      const { userId, sessionId } = await authenticatedSession(request, jwtSecret);
      return issueRewardToken(pool, { userId, sessionId, reward: request.body.reward, nowMs: now() });
    },
  );

  app.get<{ Params: { token: string } }>('/v1/ads/reward-token/:token', async (request) =>
    tokenStatus(pool, await authenticatedUserId(request, jwtSecret), request.params.token, now()),
  );

  app.get('/v1/boosts', async (request) =>
    listBoosts(pool, await authenticatedUserId(request, jwtSecret), now()),
  );

  const seedParams = {
    type: 'object',
    required: ['seed'],
    properties: { seed: { type: 'string', pattern: '^[0-9a-f]{16}$' } },
  } as const;

  app.post<{ Params: { seed: string } }>(
    '/v1/rounds/:seed/continue-offer',
    { schema: { params: seedParams } },
    async (request) => {
      const { userId, sessionId } = await authenticatedSession(request, jwtSecret);
      return continueOffer(pool, { userId, sessionId, seed: request.params.seed, nowMs: now() });
    },
  );

  app.post<{ Params: { seed: string } }>(
    '/v1/rounds/:seed/continue',
    { schema: { params: seedParams } },
    async (request) =>
      continueRound(pool, {
        userId: await authenticatedUserId(request, jwtSecret),
        seed: request.params.seed,
        nowMs: now(),
      }),
  );

  app.post('/v1/streak/save', async (request) => {
    const userId = await authenticatedUserId(request, jwtSecret);
    return useStreakSave(pool, { userId, config: await configForUser(pool, userId), nowMs: now() });
  });

  // AdMob server-side verification. The raw query string is what Google signed.
  app.get('/v1/callbacks/ads/admob', async (request, reply) => {
    const url = request.raw.url ?? '';
    const rawQuery = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
    const result = await handleAdmobCallback(pool, deps.ssv, rawQuery, now());
    return reply.code(result.httpStatus).send({ outcome: result.outcome });
  });

  const signer = deps.devSigner;
  if (signer) {
    // Google's test ad units never call our server, so in development the app
    // asks for a callback signed with the local test key. It goes through
    // exactly the same checks as a real one.
    app.post<{ Body: { token: string } }>(
      '/dev/ads/simulate-ssv',
      {
        schema: {
          body: {
            type: 'object',
            additionalProperties: false,
            required: ['token'],
            properties: { token: { type: 'string', minLength: 1, maxLength: 64 } },
          },
        },
      },
      async (request) => {
        const userId = await authenticatedUserId(request, jwtSecret);
        const owned = await pool.query('SELECT 1 FROM ad_views WHERE token = $1 AND user_id = $2', [
          request.body.token,
          userId,
        ]);
        if (!owned.rowCount) throw new AuthError('unknown_token', 404);
        const query = signer.signedQuery({
          ad_network: '5450213213286189855',
          ad_unit: DEV_AD_UNIT,
          custom_data: request.body.token,
          reward_amount: '1',
          reward_item: 'boost',
          timestamp: String(now()),
          transaction_id: randomUUID().replaceAll('-', ''),
          user_id: userId,
        });
        const result = await handleAdmobCallback(pool, deps.ssv, query, now());
        return { outcome: result.outcome, reason: result.reason };
      },
    );
  }
}

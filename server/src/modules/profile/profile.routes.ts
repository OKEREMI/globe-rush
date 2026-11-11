import type { FastifyInstance } from 'fastify';
import { authenticatedUserId } from '../auth/auth.routes.js';
import type { RoundRouteDeps } from '../puzzles/rounds.routes.js';
import {
  homeFor,
  readSettings,
  recordEvents,
  saveSettings,
  setDisplayName,
  walletActivity,
  walletFor,
  type AnalyticsEvent,
  type Settings,
} from './profile.service.js';

/** The only events the app may send: product events, never money (docs/analytics-plan.md). */
export const EVENT_NAMES = [
  'app_open',
  'round_finish',
  'daily_finish',
  'share',
  'tutorial_finish',
  'practice_start',
  'ad_offer_shown',
  'ad_started',
  'ad_completed',
  'boost_granted',
  'boost_used',
  'interstitial_shown',
  'game_over',
  'continue_used',
  'frame_stats',
  'invite_offered',
  'invite_shared',
];
const MAX_EVENTS = 50;

const flag = { type: 'boolean' } as const;

export function registerProfileRoutes(
  app: FastifyInstance,
  deps: RoundRouteDeps,
  phoneKey: Buffer,
): void {
  const { pool, jwtSecret } = deps;
  const userOf = (request: Parameters<typeof authenticatedUserId>[0]) =>
    authenticatedUserId(request, jwtSecret);

  app.get('/v1/home', async (request) =>
    homeFor(pool, { userId: await userOf(request), nowMs: Date.now(), phoneKey }),
  );

  app.get('/v1/wallet', async (request) =>
    walletFor(pool, { userId: await userOf(request), nowMs: Date.now() }),
  );

  app.get<{ Querystring: { before?: string } }>(
    '/v1/wallet/activity',
    { schema: { querystring: { type: 'object', properties: { before: { type: 'string', format: 'date-time' } } } } },
    async (request) => walletActivity(pool, { userId: await userOf(request), before: request.query.before }),
  );

  app.get('/v1/settings', async (request) => readSettings(pool, await userOf(request)));

  app.put<{ Body: Partial<Settings> }>(
    '/v1/settings',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: { large_text: flag, calm_mode: flag, sound: flag, haptics: flag, music: flag },
        },
      },
    },
    async (request) => saveSettings(pool, await userOf(request), request.body),
  );

  app.put<{ Body: { name: string } }>(
    '/v1/profile/name',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['name'],
          properties: { name: { type: 'string', maxLength: 60 } },
        },
      },
    },
    async (request) => ({
      name: await setDisplayName(pool, await userOf(request), request.body.name),
    }),
  );

  app.post<{ Body: { events: AnalyticsEvent[] } }>(
    '/v1/events',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['events'],
          properties: {
            events: {
              type: 'array',
              maxItems: MAX_EVENTS,
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'at_ms'],
                properties: {
                  name: { type: 'string', enum: EVENT_NAMES },
                  at_ms: { type: 'integer', minimum: 0 },
                  // A short fixed list, so no personal data can be sent.
                  props: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      // A short code such as a puzzle type, "greatResult" or
                      // "home:p90": it starts with a letter and has no spaces or
                      // "@", so a phone number, full name or email cannot be sent.
                      type: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9_:.-]{0,39}$' },
                      value: { type: 'integer' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      await recordEvents(pool, await userOf(request), request.body.events);
      return reply.code(204).send();
    },
  );
}

import { listSchema, type ListQuery } from '../staff/listing.js';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { authenticatedUserId } from '../auth/auth.routes.js';
import { actorOf } from '../staff/staff.service.js';
import type { StaffGuard } from '../staff/staff.routes.js';
import {
  campaignReport,
  completeSponsoredVideo,
  createCampaign,
  createSponsor,
  listSponsors,
  sponsorDetails,
  SPONSOR_SORTABLE,
  nextSponsoredVideo,
  setCampaignStatus,
  type NewCampaign,
} from './sponsors.service.js';

export interface SponsorRouteDeps {
  pool: pg.Pool;
  jwtSecret: Uint8Array;
  guard?: StaffGuard;
  now?: () => number;
}

const text = { type: 'string', minLength: 1, maxLength: 500 } as const;
const count = { type: 'integer', minimum: 0 } as const;

export function registerSponsorRoutes(app: FastifyInstance, deps: SponsorRouteDeps): void {
  const { pool, jwtSecret } = deps;
  const now = deps.now ?? Date.now;

  app.get('/v1/sponsored-videos/next', async (request) =>
    nextSponsoredVideo(pool, { userId: await authenticatedUserId(request, jwtSecret), nowMs: now() }),
  );

  app.post<{ Params: { viewId: string } }>('/v1/sponsored-videos/:viewId/complete', async (request) =>
    completeSponsoredVideo(pool, {
      userId: await authenticatedUserId(request, jwtSecret),
      viewToken: request.params.viewId,
      nowMs: now(),
    }),
  );

  const guard = deps.guard;
  if (!guard) return;
  const preHandler = guard('admin');

  app.post<{ Body: { name: string; logo_url?: string; contact?: string } }>(
    '/admin/sponsors',
    {
      preHandler,
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['name'],
          properties: { name: text, logo_url: text, contact: text },
        },
      },
    },
    async (request, reply) => reply.code(201).send(await createSponsor(pool, request.body, actorOf(request.staff!))),
  );

  app.get<{ Querystring: ListQuery }>(
    '/admin/sponsors',
    { preHandler: guard('viewer'), schema: { querystring: listSchema(SPONSOR_SORTABLE) } },
    (request) => listSponsors(pool, request.query),
  );

  app.get<{ Params: { id: string } }>(
    '/admin/sponsors/:id',
    { preHandler: guard('viewer'), schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } },
    (request) => sponsorDetails(pool, request.params.id),
  );

  app.get('/admin/sponsor-campaigns', { preHandler: guard('viewer') }, () => campaignReport(pool));

  app.post<{ Body: NewCampaign }>(
    '/admin/sponsor-campaigns',
    {
      preHandler,
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: [
            'sponsor_id', 'country', 'placement', 'video_url', 'video_ms', 'rp_per_view',
            'price_per_view_kobo', 'daily_cap_per_user', 'budget_views', 'budget_rp',
          ],
          properties: {
            sponsor_id: { type: 'string', format: 'uuid' },
            country: { type: 'string', pattern: '^[A-Z]{2}$' },
            placement: { type: 'string', enum: ['continue', 'rp_offer'] },
            video_url: { type: 'string', pattern: '^https://' },
            video_ms: { type: 'integer', minimum: 1000 },
            rp_per_view: count,
            price_per_view_kobo: count,
            daily_cap_per_user: { type: 'integer', minimum: 1 },
            budget_views: count,
            budget_rp: count,
          },
        },
      },
    },
    async (request, reply) => reply.code(201).send(await createCampaign(pool, request.body, actorOf(request.staff!))),
  );

  app.post<{ Params: { id: string }; Body: { status: 'live' | 'paused' | 'ended' } }>(
    '/admin/sponsor-campaigns/:id/status',
    {
      preHandler,
      schema: {
        params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } },
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['status'],
          properties: { status: { type: 'string', enum: ['live', 'paused', 'ended'] } },
        },
      },
    },
    async (request) => setCampaignStatus(pool, request.params.id, request.body.status, actorOf(request.staff!)),
  );
}

import { overview } from './overview.service.js';
import { listSchema } from './listing.js';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { StaffGuard } from './staff.routes.js';
import {
  auditLog,
  decideAdjustment,
  pendingAdjustments,
  requestAdjustment,
  resolveRiskFlag,
  auditPaged,
  addStaffNote,
  playerLedger,
  LEDGER_SORTABLE,
  type LedgerListQuery,
  AUDIT_SORTABLE,
  type AuditListQuery,
  listUsers,
  USER_SORTABLE,
  type UserListQuery,
  setWalletFrozen,
  userRecord,
} from './users.service.js';

export interface StaffToolDeps {
  pool: pg.Pool;
  phoneHashKey: Buffer;
  guard: StaffGuard;
}

const uuidParams = { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } as const;
const reasonBody = {
  type: 'object',
  additionalProperties: false,
  required: ['reason'],
  properties: { reason: { type: 'string', minLength: 3, maxLength: 300 } },
} as const;

export function registerStaffToolRoutes(app: FastifyInstance, deps: StaffToolDeps): void {
  const { pool, guard } = deps;

  app.get<{ Querystring: { country?: string } }>(
    '/admin/overview',
    {
      preHandler: guard('viewer'),
      schema: { querystring: { type: 'object', additionalProperties: false, properties: { country: { type: 'string', pattern: '^[A-Z]{2}$' } } } },
    },
    (request) => overview(pool, request.query.country ?? 'NG', Date.now()),
  );

  app.get<{ Querystring: UserListQuery }>(
    '/admin/users',
    {
      preHandler: guard('viewer'),
      schema: {
        querystring: listSchema(USER_SORTABLE, {
          status: { type: 'string', enum: ['active', 'frozen', 'deleted'] },
          age: { type: 'string', enum: ['adult', 'under18'] },
        }),
      },
    },
    (request) => listUsers(pool, deps.phoneHashKey, request.query),
  );

  app.get<{ Params: { id: string }; Querystring: LedgerListQuery }>(
    '/admin/users/:id/ledger',
    {
      preHandler: guard('viewer'),
      schema: {
        params: uuidParams,
        querystring: listSchema(LEDGER_SORTABLE, {
          currency: { type: 'string', enum: ['RP', 'XP'] },
          reason: { type: 'string', enum: ['round', 'streak', 'challenge', 'prize_award', 'sponsor_view', 'offer', 'referral', 'withdrawal', 'reversal', 'adjustment'] },
        }),
      },
    },
    (request) => playerLedger(pool, request.params.id, request.query),
  );

  app.post<{ Params: { id: string }; Body: { body: string } }>(
    '/admin/users/:id/notes',
    {
      preHandler: guard('reviewer'),
      schema: {
        params: uuidParams,
        body: { type: 'object', additionalProperties: false, required: ['body'], properties: { body: { type: 'string', minLength: 3, maxLength: 2000 } } },
      },
    },
    async (request, reply) => reply.code(201).send(await addStaffNote(pool, { userId: request.params.id, body: request.body.body, staff: request.staff! })),
  );

  app.get<{ Params: { id: string } }>('/admin/users/:id', { preHandler: guard('viewer'), schema: { params: uuidParams } }, (request) =>
    userRecord(pool, request.params.id),
  );

  for (const [path, frozen] of [
    ['freeze', true],
    ['unfreeze', false],
  ] as const) {
    app.post<{ Params: { id: string }; Body: { reason: string } }>(
      `/admin/users/:id/${path}`,
      { preHandler: guard('reviewer'), schema: { params: uuidParams, body: reasonBody } },
      (request) => setWalletFrozen(pool, { userId: request.params.id, frozen, reason: request.body.reason, staff: request.staff! }),
    );
  }

  app.post<{ Params: { id: string }; Body: { reason: string } }>(
    '/admin/risk-flags/:id/resolve',
    { preHandler: guard('reviewer'), schema: { params: uuidParams, body: reasonBody } },
    (request) => resolveRiskFlag(pool, { id: request.params.id, note: request.body.reason, staff: request.staff! }),
  );

  app.get('/admin/adjustments', { preHandler: guard('viewer') }, () => pendingAdjustments(pool));

  app.post<{ Body: { user_id: string; amount_rp: number; reason: string } }>(
    '/admin/adjustments',
    {
      preHandler: guard('admin'),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['user_id', 'amount_rp', 'reason'],
          properties: {
            user_id: { type: 'string', format: 'uuid' },
            amount_rp: { type: 'integer', minimum: -10000000, maximum: 10000000 },
            reason: { type: 'string', minLength: 5, maxLength: 300 },
          },
        },
      },
    },
    async (request, reply) =>
      reply.code(201).send(
        await requestAdjustment(pool, {
          userId: request.body.user_id,
          amountRp: request.body.amount_rp,
          reason: request.body.reason,
          staff: request.staff!,
        }),
      ),
  );

  app.post<{ Params: { id: string }; Body: { approve: boolean } }>(
    '/admin/adjustments/:id/decide',
    {
      preHandler: guard('admin'),
      schema: {
        params: uuidParams,
        body: { type: 'object', additionalProperties: false, required: ['approve'], properties: { approve: { type: 'boolean' } } },
      },
    },
    (request) => decideAdjustment(pool, { id: request.params.id, approve: request.body.approve, staff: request.staff! }),
  );

  app.get<{ Querystring: AuditListQuery }>(
    '/admin/audit',
    {
      preHandler: guard('viewer'),
      schema: {
        querystring: listSchema(AUDIT_SORTABLE, {
          entity: { type: 'string', maxLength: 40 },
          entity_id: { type: 'string', maxLength: 80 },
          actor: { type: 'string', enum: ['staff', 'system', 'user', 'webhook', 'cli', 'dev'] },
        }),
      },
    },
    (request) => auditPaged(pool, request.query),
  );
}

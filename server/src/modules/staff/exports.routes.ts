import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { financeSummary } from '../payouts/finance.service.js';
import { listWithdrawalsPaged, WITHDRAWAL_SORTABLE, type WithdrawalListQuery } from '../payouts/withdrawals.service.js';
import { adminPoolsPaged, POOL_SORTABLE, type PoolListQuery } from '../prizes/prizes.service.js';
import { EXPORT_TYPES, maskLast4, toCsv, toXlsx, type Cell, type Sheet } from './export.js';
import { listSchema, type ListQuery } from './listing.js';
import { actorOf, writeAudit } from './staff.service.js';
import type { StaffGuard } from './staff.routes.js';
import { AUDIT_SORTABLE, auditPaged, listUsers, USER_SORTABLE, type AuditListQuery, type UserListQuery } from './users.service.js';

// Exports for admins (M5): CSV or Excel, with the same filters as the table
// on screen, every row (up to 10,000), and each export in the audit log.
// Phone and account numbers only ever appear as their last 4 digits.

export const EXPORT_MAX_ROWS = 10_000;
const PAGE = '100';

type Format = keyof typeof EXPORT_TYPES;
type Paged<T> = (query: T & { page: string; page_size: string }) => Promise<{ rows: Record<string, unknown>[]; total: number }>;

/** Every page of a list, up to the cap. */
async function allRows<T extends ListQuery>(list: Paged<T>, query: T): Promise<{ rows: Record<string, unknown>[]; total: number }> {
  const rows: Record<string, unknown>[] = [];
  let total = 0;
  for (let page = 1; rows.length < EXPORT_MAX_ROWS; page += 1) {
    const result = await list({ ...query, page: String(page), page_size: PAGE });
    total = result.total;
    rows.push(...result.rows);
    if (result.rows.length < Number(PAGE)) break;
  }
  return { rows: rows.slice(0, EXPORT_MAX_ROWS), total };
}

/** Lagos wall-clock time, "2026-11-10 22:31", the same as on screen. */
export function lagosTime(value: unknown): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() + 3600_000).toISOString().slice(0, 16).replace('T', ' ');
}

const naira = (kobo: unknown): number => Math.round(Number(kobo ?? 0)) / 100;
const text = (value: unknown): Cell => (value === null || value === undefined ? '' : String(value));

interface ExportKind<T extends ListQuery> {
  title: string;
  schema: object;
  /** What the filters asked for, kept in the audit log (no personal data in them). */
  build: (pool: pg.Pool, deps: ExportDeps, query: T) => Promise<{ sheet: Sheet; total: number }>;
}

interface ExportDeps {
  phoneHashKey: Buffer;
  now: () => number;
}

const KINDS: Record<string, ExportKind<never>> = {
  withdrawals: {
    title: 'Withdrawals',
    schema: listSchema(WITHDRAWAL_SORTABLE, {
      status: { type: 'string', enum: ['in_review', 'held', 'approved', 'sending', 'sent', 'paid', 'failed', 'rejected', 'cancelled'] },
      method: { type: 'string', enum: ['bank', 'airtime'] },
    }),
    build: async (pool, _deps, query: WithdrawalListQuery) => {
      const { rows, total } = await allRows((q) => listWithdrawalsPaged(pool, q), query);
      return {
        total,
        sheet: {
          name: 'Withdrawals',
          headers: ['Withdrawal id', 'Asked (Lagos)', 'Player id', 'Method', 'To', 'Account', 'Name at bank', 'RP', 'Naira', 'Status', 'Note', 'Updated (Lagos)'],
          rows: rows.map((w) => [
            text(w.id), lagosTime(w.created_at), text(w.user_id), w.method === 'bank' ? 'Bank transfer' : 'Airtime',
            w.method === 'bank' ? text(w.bank_name) : 'Sign-up phone', maskLast4(w.account_last4 as string), text(w.resolved_name),
            Number(w.amount_rp), naira(w.amount_kobo), text(w.status), text(w.reason), lagosTime(w.updated_at),
          ]),
        },
      };
    },
  },
  players: {
    title: 'Players',
    schema: listSchema(USER_SORTABLE, {
      status: { type: 'string', enum: ['active', 'frozen', 'deleted'] },
      age: { type: 'string', enum: ['adult', 'under18'] },
    }),
    build: async (pool, deps, query: UserListQuery) => {
      const { rows, total } = await allRows((q) => listUsers(pool, deps.phoneHashKey, q), query);
      return {
        total,
        sheet: {
          name: 'Players',
          headers: ['Player id', 'Name', 'Name chosen', 'Phone', 'Country', 'Status', 'Age', 'RP available', 'Joined (Lagos)', 'Last active (Lagos)'],
          rows: rows.map((u) => [
            text(u.id), text(u.name), u.name_generated ? 'No' : 'Yes', maskLast4(u.phone_last4 as string), text(u.country),
            u.frozen ? 'Wallet frozen' : text(u.status), u.is_adult ? 'Adult' : 'Under 18', Number(u.rp_available),
            lagosTime(u.created_at), lagosTime(u.last_active),
          ]),
        },
      };
    },
  },
  'prize-pools': {
    title: 'Prize pools',
    schema: listSchema(POOL_SORTABLE, {
      status: { type: 'string', enum: ['draft', 'live', 'settling', 'settled', 'cancelled'] },
      mode: { type: 'string', enum: ['daily', 'quick'] },
    }),
    build: async (pool, _deps, query: PoolListQuery) => {
      const { rows, total } = await allRows((q) => adminPoolsPaged(pool, q), query);
      return {
        total,
        sheet: {
          name: 'Prize pools',
          headers: ['Pool id', 'Title', 'Sponsor', 'Mode', 'Starts (Lagos)', 'Ends (Lagos)', 'Total RP', 'Winners', 'Status'],
          rows: rows.map((p) => [
            text(p.id), text(p.title), text(p.sponsor), p.mode === 'daily' ? 'Daily Puzzle' : 'Quick Rounds',
            lagosTime(p.period_start), lagosTime(p.period_end), Number(p.total_rp), Number(p.winners_count), text(p.status),
          ]),
        },
      };
    },
  },
  audit: {
    title: 'Audit log',
    schema: listSchema(AUDIT_SORTABLE, {
      entity: { type: 'string', maxLength: 40 },
      entity_id: { type: 'string', maxLength: 80 },
      actor: { type: 'string', enum: ['staff', 'system', 'user', 'webhook', 'cli', 'dev'] },
    }),
    build: async (pool, _deps, query: AuditListQuery) => {
      const { rows, total } = await allRows((q) => auditPaged(pool, q), query);
      return {
        total,
        sheet: {
          name: 'Audit log',
          headers: ['When (Lagos)', 'Who', 'Did', 'Changed', 'Id', 'Before', 'After'],
          rows: rows.map((a) => [
            lagosTime(a.at), text(a.actor), text(a.action), text(a.entity), text(a.entity_id),
            a.before ? JSON.stringify(a.before) : '', a.after ? JSON.stringify(a.after) : '',
          ]),
        },
      };
    },
  },
  money: {
    title: 'Money in and out',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        from: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
        to: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      },
    },
    build: async (pool, deps, query: ListQuery) => {
      const summary = await financeSummary(pool, 'NG', deps.now(), { from: query.from, to: query.to });
      return {
        total: summary.days.length,
        sheet: {
          name: 'Money in and out',
          headers: ['Day (Lagos)', 'AdMob income (NGN)', 'AdMob earnings (USD)', 'Naira per USD', 'Sponsor money (NGN)', 'Payouts paid (NGN)'],
          rows: summary.days.map((d) => [
            text(d.day), naira(d.ad_income_kobo),
            d.admob_usd_micros === null ? '' : Number(d.admob_usd_micros) / 1e6,
            d.admob_usd_to_kobo === null || d.admob_usd_to_kobo === undefined ? '' : Number(d.admob_usd_to_kobo) / 100,
            naira(d.sponsor_kobo), naira(d.payouts_kobo),
          ]),
        },
      };
    },
  },
};

export const EXPORT_KINDS = Object.keys(KINDS);

export function registerExportRoutes(app: FastifyInstance, deps: { pool: pg.Pool; guard: StaffGuard; phoneHashKey: Buffer; now?: () => number }): void {
  const now = deps.now ?? Date.now;
  for (const [kind, spec] of Object.entries(KINDS)) {
    const base = spec.schema as { properties: Record<string, object> };
    const schema = { ...base, properties: { ...base.properties, format: { type: 'string', enum: ['csv', 'xlsx'] } }, required: ['format'] };
    app.get<{ Querystring: Record<string, string> & { format: Format } }>(
      `/admin/export/${kind}`,
      { preHandler: deps.guard('admin'), schema: { querystring: schema } },
      async (request, reply) => {
        const { format, ...filters } = request.query;
        const { sheet, total } = await spec.build(deps.pool, { phoneHashKey: deps.phoneHashKey, now }, filters as never);
        const file = format === 'csv' ? toCsv(sheet) : toXlsx(sheet, new Date(now()));
        await writeAudit(deps.pool, {
          actor: actorOf(request.staff!),
          action: 'export',
          entity: 'export',
          entityId: kind,
          after: { format, filters, rows: sheet.rows.length, total, capped: total > sheet.rows.length },
        });
        const day = lagosTime(new Date(now())).slice(0, 10);
        return reply
          .header('content-type', EXPORT_TYPES[format])
          .header('content-disposition', `attachment; filename="globe-rush-${kind}-${day}.${format}"`)
          .header('cache-control', 'no-store')
          .header('x-export-rows', String(sheet.rows.length))
          .send(file);
      },
    );
  }
}

import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import { configForUser, toCreditPolicy } from '../config/config.service.js';
import { canEarnRp } from '../puzzles/challenges.service.js';
import { creditInTransaction } from '../ledger/ledger.service.js';
import { orderBy, paging, Where, type ListQuery } from '../staff/listing.js';
import { pickCampaign, startView, type Placement } from './campaigns.js';

// Direct sponsor videos (decision E8, flag off). Only an `rp_offer` view may
// credit RP (ref_type sponsor_view); a `continue` view gives lives only.

async function localDay(db: pg.Pool | pg.PoolClient, timezone: string, nowMs: number): Promise<string> {
  const result = await db.query<{ day: string }>(
    `SELECT (to_timestamp($1 / 1000.0) AT TIME ZONE $2)::date::text AS day`,
    [nowMs, timezone],
  );
  return result.rows[0]!.day;
}

async function countryOf(db: pg.Pool | pg.PoolClient, userId: string): Promise<string> {
  const result = await db.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [userId]);
  return result.rows[0]!.country;
}

/** GET /v1/sponsored-videos/next: an RP video, or nothing (always nothing while the flag is off). */
export async function nextSponsoredVideo(pool: pg.Pool, input: { userId: string; nowMs: number }) {
  return withTransaction(pool, async (client) => {
    const config = await configForUser(client, input.userId);
    if (!config.flags.sponsored_videos) return { video: null };
    if (!(await canEarnRp(client, input.userId, input.nowMs))) return { video: null };
    const day = await localDay(client, config.timezone, input.nowMs);
    const campaign = await pickCampaign(client, {
      userId: input.userId,
      country: await countryOf(client, input.userId),
      config,
      placement: 'rp_offer',
      day,
    });
    if (!campaign) return { video: null };
    const view = await startView(client, {
      campaign,
      userId: input.userId,
      purpose: 'rp_offer',
      day,
      nowMs: input.nowMs,
    });
    return {
      video: { view_id: view.token, video_url: campaign.video_url, video_ms: campaign.video_ms, rp: campaign.rp_per_view },
    };
  });
}

interface ViewRow {
  id: string;
  user_id: string;
  purpose: Placement;
  status: string;
  started_at: Date;
  campaign_id: string;
  video_ms: number;
  rp_per_view: number;
  budget_rp: number;
  spent_rp: number;
}

/**
 * POST /v1/sponsored-videos/{viewId}/complete: our own player reports the end.
 * The server checks the single-use id and that the full length really passed.
 */
export async function completeSponsoredVideo(
  pool: pg.Pool,
  input: { userId: string; viewToken: string; nowMs: number },
) {
  return withTransaction(pool, async (client) => {
    const found = await client.query<ViewRow>(
      `SELECT v.id, v.user_id, v.purpose, v.status, v.started_at, v.campaign_id,
              c.video_ms, c.rp_per_view, c.budget_rp, c.spent_rp
       FROM sponsor_video_views v JOIN sponsor_campaigns c ON c.id = v.campaign_id
       WHERE v.token = $1 FOR UPDATE OF v, c`,
      [input.viewToken],
    );
    const view = found.rows[0];
    if (!view || view.user_id !== input.userId) throw new AuthError('unknown_view', 404);
    if (view.status !== 'started') throw new AuthError('view_used', 409);
    if (input.nowMs - view.started_at.getTime() < view.video_ms) {
      await client.query(`UPDATE sponsor_video_views SET status = 'rejected' WHERE id = $1`, [view.id]);
      return { status: 'rejected' as const, reason: 'too_fast' };
    }
    await client.query(
      `UPDATE sponsor_video_views SET status = 'completed', completed_at = to_timestamp($2 / 1000.0)
       WHERE id = $1`,
      [view.id, input.nowMs],
    );
    // Counted per view for the sponsor's bill. A view started just before the
    // budget ran out still completes for the player but is not billed.
    await client.query(
      'UPDATE sponsor_campaigns SET views_used = views_used + 1 WHERE id = $1 AND views_used < budget_views',
      [view.campaign_id],
    );
    if (view.purpose === 'continue' || view.rp_per_view === 0) return { status: 'completed' as const, rp: 0 };

    const config = await configForUser(client, input.userId);
    if (!config.flags.sponsored_videos) throw new AuthError('sponsored_videos_off', 409);
    if (view.spent_rp + view.rp_per_view > view.budget_rp) throw new AuthError('budget_exhausted', 409);
    if (!(await canEarnRp(client, input.userId, input.nowMs))) throw new AuthError('not_eligible', 409);
    await creditInTransaction(client, {
      userId: input.userId,
      currency: 'RP',
      amount: view.rp_per_view,
      reason: 'sponsor_view',
      refType: 'sponsor_view',
      refId: view.id,
      policy: toCreditPolicy(config),
    });
    await client.query('UPDATE sponsor_campaigns SET spent_rp = spent_rp + $2 WHERE id = $1', [
      view.campaign_id,
      view.rp_per_view,
    ]);
    return { status: 'completed' as const, rp: view.rp_per_view };
  });
}

// ---------------------------------------------------------------------------
// Admin

export interface NewCampaign {
  sponsor_id: string;
  country: string;
  placement: Placement;
  video_url: string;
  video_ms: number;
  rp_per_view: number;
  price_per_view_kobo: number;
  daily_cap_per_user: number;
  budget_views: number;
  budget_rp: number;
}

async function audit(
  client: pg.PoolClient,
  actor: string,
  action: string,
  entity: string,
  id: string,
  after: unknown,
) {
  await client.query(
    `INSERT INTO audit_log (actor, action, entity, entity_id, after) VALUES ($1, $2, $3, $4, $5)`,
    [actor, action, entity, id, JSON.stringify(after)],
  );
}

export const SPONSOR_SORTABLE = ['added', 'name', 'paid', 'pools'] as const;

/** Every sponsor, newest first, 25 a page, with how much is attached to each. */
export async function listSponsors(pool: pg.Pool, query: ListQuery = {}) {
  const where = new Where();
  const q = query.q?.trim() ?? '';
  if (q) {
    const text = where.param(`%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
    where.add(`(s.name ILIKE ${text} OR s.contact ILIKE ${text})`);
  }
  where.dateRange('s.created_at', query);
  const { page, pageSize, offset } = paging(query);
  const total = await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM sponsors s ${where.sql()}`, where.params);
  const rows = await pool.query(
    `SELECT * FROM (
       SELECT s.id, s.name, s.contact, s.created_at,
         (SELECT count(*)::int FROM sponsor_campaigns c WHERE c.sponsor_id = s.id) AS campaigns,
         (SELECT count(*)::int FROM prize_pools p WHERE p.sponsor_id = s.id) AS prize_pools,
         (SELECT COALESCE(SUM(amount_kobo), 0)::bigint FROM sponsor_payments m WHERE m.sponsor_id = s.id) AS paid_kobo
       FROM sponsors s ${where.sql()}
     ) s ${orderBy(query, { added: 's.created_at', name: 'lower(s.name)', paid: 's.paid_kobo', pools: 's.prize_pools' }, { sort: 'added', dir: 'desc' }, 's.id')}
     LIMIT ${pageSize} OFFSET ${offset}`,
    where.params,
  );
  return { rows: rows.rows.map((row) => ({ ...row, paid_kobo: Number(row.paid_kobo) })), total: total.rows[0]!.n, page, page_size: pageSize };
}

/** One sponsor with its campaigns, the payments received and its prize pools. */
export async function sponsorDetails(pool: pg.Pool, id: string) {
  const sponsor = await pool.query('SELECT id, name, contact, notes, created_at FROM sponsors WHERE id = $1', [id]);
  if (!sponsor.rows[0]) throw new AuthError('unknown_sponsor', 404);
  const [campaigns, payments, pools] = await Promise.all([
    pool.query(
      `SELECT id, placement, status, budget_views, views_used, rp_per_view, price_per_view_kobo, created_at
       FROM sponsor_campaigns WHERE sponsor_id = $1 ORDER BY created_at DESC`,
      [id],
    ),
    pool.query(
      `SELECT p.id, p.amount_kobo::bigint AS amount_kobo, p.received_on, p.reference, s.email AS entered_by, p.entered_at
       FROM sponsor_payments p LEFT JOIN staff_users s ON s.id = p.entered_by
       WHERE p.sponsor_id = $1 ORDER BY p.received_on DESC, p.entered_at DESC`,
      [id],
    ),
    pool.query(
      `SELECT id, title, mode, status, total_rp, period_start, period_end FROM prize_pools WHERE sponsor_id = $1 ORDER BY period_end DESC`,
      [id],
    ),
  ]);
  const paymentRows = payments.rows.map((row) => ({ ...row, amount_kobo: Number(row.amount_kobo) }));
  return {
    sponsor: sponsor.rows[0],
    campaigns: campaigns.rows,
    payments: paymentRows,
    paid_kobo: paymentRows.reduce((sum, row) => sum + row.amount_kobo, 0),
    pools: pools.rows,
  };
}

export function createSponsor(
  pool: pg.Pool,
  input: { name: string; logo_url?: string; contact?: string },
  actor: string,
) {
  const name = input.name.trim();
  if (name.length < 2) throw new AuthError('name_too_short', 400);
  return withTransaction(pool, async (client) => {
    // One sponsor per name (found in the M5 test: a double tap made two).
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('sponsors'))`);
    const same = await client.query('SELECT 1 FROM sponsors WHERE lower(name) = lower($1)', [name]);
    if (same.rowCount) throw new AuthError('sponsor_exists', 409);
    const result = await client.query<{ id: string }>(
      `INSERT INTO sponsors (name, logo_url, contact) VALUES ($1, $2, $3) RETURNING id`,
      [name, input.logo_url ?? null, input.contact?.trim() || null],
    );
    const id = result.rows[0]!.id;
    await audit(client, actor, 'create', 'sponsor', id, input);
    return { id };
  });
}

export function createCampaign(pool: pg.Pool, input: NewCampaign, actor: string) {
  if (input.placement === 'continue' && input.rp_per_view !== 0) {
    throw new AuthError('continue_videos_pay_no_rp', 400);
  }
  return withTransaction(pool, async (client) => {
    const result = await client.query<{ id: string }>(
      `INSERT INTO sponsor_campaigns
         (sponsor_id, country, placement, video_url, video_ms, rp_per_view, price_per_view_kobo,
          daily_cap_per_user, budget_views, budget_rp)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [
        input.sponsor_id, input.country, input.placement, input.video_url, input.video_ms,
        input.rp_per_view, input.price_per_view_kobo, input.daily_cap_per_user, input.budget_views,
        input.budget_rp,
      ],
    );
    const id = result.rows[0]!.id;
    await audit(client, actor, 'create', 'sponsor_campaign', id, input);
    return { id, status: 'draft' };
  });
}

export function setCampaignStatus(
  pool: pg.Pool,
  id: string,
  status: 'live' | 'paused' | 'ended',
  actor: string,
) {
  return withTransaction(pool, async (client) => {
    const result = await client.query('UPDATE sponsor_campaigns SET status = $2 WHERE id = $1', [id, status]);
    if (!result.rowCount) throw new AuthError('unknown_campaign', 404);
    await audit(client, actor, 'set_status', 'sponsor_campaign', id, { status });
    return { id, status };
  });
}

/** Per-view billing report: completed views and the amount owed, per campaign and day. */
export async function campaignReport(pool: pg.Pool) {
  const campaigns = await pool.query(
    `SELECT c.id, s.name AS sponsor, c.country, c.placement, c.status, c.budget_views, c.views_used,
            c.price_per_view_kobo, c.views_used * c.price_per_view_kobo AS billable_kobo,
            c.budget_rp, c.spent_rp
     FROM sponsor_campaigns c JOIN sponsors s ON s.id = c.sponsor_id
     ORDER BY c.created_at`,
  );
  const daily = await pool.query(
    `SELECT campaign_id, local_day::text AS day, count(*)::int AS views
     FROM sponsor_video_views WHERE status = 'completed'
     GROUP BY campaign_id, local_day ORDER BY local_day`,
  );
  return { campaigns: campaigns.rows, daily: daily.rows };
}

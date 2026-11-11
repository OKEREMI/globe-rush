import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import { getLiveConfig, toCreditPolicy } from '../config/config.service.js';
import { creditInTransaction } from '../ledger/ledger.service.js';
import { orderBy, paging, Where, type ListQuery } from '../staff/listing.js';
import { actorOf, writeAudit, type Staff } from '../staff/staff.service.js';

// Sponsor prize pools (prompt 3b, decision G30). Results come only from stored,
// server-verified scores, so settling again gives the same winners.

type Db = pg.Pool | pg.PoolClient;

export interface PoolRow {
  id: string;
  sponsor_id: string;
  sponsor_name?: string;
  country: string;
  mode: 'daily' | 'quick';
  quick_method: 'best_round' | 'weekly_total';
  title: string;
  rules: string;
  period_start: Date;
  period_end: Date;
  total_rp: number;
  winners_count: number;
  /** Basis points per place, best first; they add up to at most 10,000. */
  payout_split: number[];
  status: 'draft' | 'live' | 'settling' | 'settled' | 'cancelled';
}

export interface Standing {
  rank: number;
  user_id: string;
  score: number;
  reached_at: Date;
}

/**
 * Eligible players, best first. Adults only, active, wallet not frozen, the
 * pool's country. Offline and boosted rounds never rank; a continued round
 * counts its score at Game Over. Ties go to the earliest finish, then user id
 * so the order is always the same.
 */
export async function standings(db: Db, pool: PoolRow, limit: number): Promise<Standing[]> {
  const eligible = `u.status = 'active' AND u.wallet_frozen_at IS NULL AND u.country = $3
                    AND COALESCE(u.adult_from <= ($2::timestamptz AT TIME ZONE 'UTC')::date, false)`;
  const sql =
    pool.mode === 'daily'
      ? `SELECT row_number() OVER (ORDER BY best.score, best.reached_at, best.user_id)::int AS rank,
                best.user_id, best.score, best.reached_at
         FROM (SELECT DISTINCT ON (a.user_id) a.user_id, a.rank_time_ms AS score, a.submitted_at AS reached_at
               FROM daily_attempts a JOIN users u ON u.id = a.user_id
               WHERE a.status = 'finished' AND a.rank_time_ms IS NOT NULL
                 AND a.submitted_at >= $1 AND a.submitted_at < $2 AND ${eligible}
               ORDER BY a.user_id, a.rank_time_ms, a.submitted_at) best
         ORDER BY rank LIMIT $4`
      : `WITH eligible AS (
           SELECT r.user_id, COALESCE(r.ranked_score, r.server_score) AS score, r.server_received_at AS at
           FROM rounds r JOIN users u ON u.id = r.user_id
           WHERE r.status = 'verified' AND NOT r.played_offline AND r.boosts_used = '[]'::jsonb
             AND r.mode = 'quick' AND r.server_received_at >= $1 AND r.server_received_at < $2 AND ${eligible}
         ), totals AS (
           ${
             pool.quick_method === 'best_round'
               ? `SELECT DISTINCT ON (user_id) user_id, score, at AS reached_at FROM eligible
                  ORDER BY user_id, score DESC, at`
               : `SELECT user_id, SUM(score)::int AS score, MAX(at) AS reached_at FROM eligible GROUP BY user_id`
           }
         )
         SELECT row_number() OVER (ORDER BY score DESC, reached_at, user_id)::int AS rank, user_id, score, reached_at
         FROM totals ORDER BY rank LIMIT $4`;
  const result = await db.query<Standing>(sql, [pool.period_start, pool.period_end, pool.country, limit]);
  return result.rows;
}

/** RP for each place: the split of the pool total, rounded down, never above the total. */
export function prizeAmounts(pool: Pick<PoolRow, 'total_rp' | 'payout_split' | 'winners_count'>): number[] {
  return pool.payout_split
    .slice(0, pool.winners_count)
    .map((bp) => Math.floor((pool.total_rp * bp) / 10000));
}

async function lockPool(client: pg.PoolClient, id: string): Promise<PoolRow> {
  const result = await client.query<PoolRow>('SELECT * FROM prize_pools WHERE id = $1 FOR UPDATE', [id]);
  if (!result.rows[0]) throw new AuthError('unknown_pool', 404);
  return result.rows[0];
}

export interface NewPool {
  sponsor_id: string;
  country: string;
  mode: 'daily' | 'quick';
  quick_method?: 'best_round' | 'weekly_total';
  title: string;
  rules: string;
  period_start: string;
  period_end: string;
  total_rp: number;
  winners_count: number;
  payout_split: number[];
}

export async function createPool(pool: pg.Pool, input: NewPool, staff: Staff) {
  if (input.payout_split.length !== input.winners_count) throw new AuthError('split_must_match_winners', 400);
  if (input.payout_split.reduce((sum, bp) => sum + bp, 0) > 10000) throw new AuthError('split_over_100_percent', 400);
  if (Date.parse(input.period_end) <= Date.parse(input.period_start)) throw new AuthError('bad_period', 400);
  // Quick Round pools rank like the country's weekly board unless set (G30).
  const config = (await getLiveConfig(pool, input.country))?.config;
  if (!config) throw new AuthError('unknown_country', 400);
  const method = input.quick_method ?? config.leaderboards.weekly_method;
  return withTransaction(pool, async (client) => {
    const result = await client.query<{ id: string }>(
      `INSERT INTO prize_pools (sponsor_id, country, mode, quick_method, title, rules, period_start, period_end,
                                total_rp, winners_count, payout_split)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        input.sponsor_id, input.country, input.mode, method, input.title, input.rules, input.period_start,
        input.period_end, input.total_rp, input.winners_count, JSON.stringify(input.payout_split),
      ],
    );
    const id = result.rows[0]!.id;
    await writeAudit(client, { actor: actorOf(staff), action: 'create', entity: 'prize_pool', entityId: id, after: input });
    return { id, status: 'draft' };
  });
}

export async function setPoolStatus(pool: pg.Pool, id: string, status: 'live' | 'cancelled', staff: Staff) {
  return withTransaction(pool, async (client) => {
    const row = await lockPool(client, id);
    const allowed = status === 'live' ? row.status === 'draft' : row.status === 'draft' || row.status === 'live';
    if (!allowed) throw new AuthError('bad_status_change', 409);
    await client.query('UPDATE prize_pools SET status = $2 WHERE id = $1', [id, status]);
    await writeAudit(client, { actor: actorOf(staff), action: `set_${status}`, entity: 'prize_pool', entityId: id });
    return { id, status };
  });
}

/**
 * Settles a finished pool: ranks eligible players, writes awards and pending
 * RP through the review window, never above the pool total. Running it again
 * returns the same winners and pays nothing more.
 */
export async function settlePool(pool: pg.Pool, id: string, input: { nowMs: number; actor: string }) {
  return withTransaction(pool, async (client) => {
    const row = await lockPool(client, id);
    if (row.status === 'settled') return awardsOf(client, id);
    if (row.status !== 'live') throw new AuthError('not_live', 409);
    if (row.period_end.getTime() > input.nowMs) throw new AuthError('not_finished', 409);
    await client.query(`UPDATE prize_pools SET status = 'settling' WHERE id = $1`, [id]);
    const amounts = prizeAmounts(row);
    const winners = await standings(client, row, amounts.length);
    const config = (await getLiveConfig(client, row.country))!.config;
    for (const [index, winner] of winners.entries()) {
      const amount = amounts[index]!;
      if (amount <= 0) continue;
      const award = await client.query<{ id: string }>(
        `INSERT INTO prize_awards (pool_id, user_id, rank, score, reached_at, rp_amount)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [id, winner.user_id, winner.rank, winner.score, winner.reached_at, amount],
      );
      await creditInTransaction(client, {
        userId: winner.user_id,
        currency: 'RP',
        amount,
        reason: 'prize_award',
        refType: 'prize_award',
        refId: award.rows[0]!.id,
        policy: toCreditPolicy(config),
      });
    }
    await client.query(`UPDATE prize_pools SET status = 'settled', settled_at = to_timestamp($2 / 1000.0) WHERE id = $1`, [
      id,
      input.nowMs,
    ]);
    const awards = await awardsOf(client, id);
    await writeAudit(client, { actor: input.actor, action: 'settle', entity: 'prize_pool', entityId: id, after: awards });
    return awards;
  });
}

export async function awardsOf(db: Db, poolId: string) {
  const result = await db.query<{ rank: number; user_id: string; score: number; rp_amount: number }>(
    'SELECT rank, user_id, score, rp_amount FROM prize_awards WHERE pool_id = $1 ORDER BY rank',
    [poolId],
  );
  return result.rows;
}

/** The settle-prize-pools job. */
export async function settleDuePools(pool: pg.Pool, nowMs: number): Promise<number> {
  const due = await pool.query<{ id: string }>(
    `SELECT id FROM prize_pools WHERE status = 'live' AND period_end <= to_timestamp($1 / 1000.0)`,
    [nowMs],
  );
  for (const { id } of due.rows) await settlePool(pool, id, { nowMs, actor: 'system:settle-prize-pools' });
  return due.rows.length;
}

async function poolsFor(db: Db, where: string, params: unknown[]): Promise<PoolRow[]> {
  const result = await db.query<PoolRow>(
    `SELECT p.*, s.name AS sponsor_name FROM prize_pools p JOIN sponsors s ON s.id = p.sponsor_id WHERE ${where}
     ORDER BY p.period_end`,
    params,
  );
  return result.rows;
}

function publicView(row: PoolRow) {
  return {
    id: row.id,
    sponsor: row.sponsor_name,
    mode: row.mode,
    title: row.title,
    rules: row.rules,
    period_start: row.period_start,
    period_end: row.period_end,
    total_rp: row.total_rp,
    winners_count: row.winners_count,
    prizes: prizeAmounts(row),
    status: row.status,
  };
}

async function viewerOf(db: Db, userId: string, nowMs: number) {
  const result = await db.query<{ country: string; adult: boolean }>(
    `SELECT country, COALESCE(adult_from <= $2::date, false) AS adult FROM users WHERE id = $1`,
    [userId, new Date(nowMs).toISOString().slice(0, 10)],
  );
  return result.rows[0]!;
}

async function myPlace(db: Db, pool: PoolRow, userId: string) {
  const all = await standings(db, pool, 100000);
  const mine = all.find((row) => row.user_id === userId);
  return mine ? { rank: mine.rank, score: mine.score, of: all.length } : null;
}

/** GET /v1/prizes/live: the country's live pools, with the player's place. */
export async function livePools(db: pg.Pool, input: { userId: string; nowMs: number }) {
  const viewer = await viewerOf(db, input.userId, input.nowMs);
  const rows = await poolsFor(db, `p.country = $1 AND p.status = 'live' AND p.period_end > to_timestamp($2 / 1000.0)`, [
    viewer.country,
    input.nowMs,
  ]);
  const pools = [];
  for (const row of rows) {
    pools.push({ ...publicView(row), you: viewer.adult ? await myPlace(db, row, input.userId) : null });
  }
  return { pools, adults_only: !viewer.adult };
}

/** GET /v1/prizes/{id}: rules, prize split, top 10 and the player's place. */
export async function poolDetails(db: pg.Pool, input: { userId: string; poolId: string; nowMs: number }) {
  const viewer = await viewerOf(db, input.userId, input.nowMs);
  const row = (await poolsFor(db, 'p.id = $1 AND p.country = $2', [input.poolId, viewer.country]))[0];
  if (!row || row.status === 'draft') throw new AuthError('unknown_pool', 404);
  const top = row.status === 'settled' ? [] : await standings(db, row, 10);
  return {
    ...publicView(row),
    top: top.map((s) => ({ rank: s.rank, score: s.score, is_you: s.user_id === input.userId })),
    winners: row.status === 'settled' ? (await awardsOf(db, row.id)).map((a) => ({ rank: a.rank, rp: a.rp_amount, is_you: a.user_id === input.userId })) : [],
    you: viewer.adult ? await myPlace(db, row, input.userId) : null,
    adults_only: !viewer.adult,
  };
}

export async function adminPools(db: pg.Pool) {
  return (await poolsFor(db, 'true', [])).map(publicView);
}

export async function previewPool(db: pg.Pool, id: string) {
  const row = (await poolsFor(db, 'p.id = $1', [id]))[0];
  if (!row) throw new AuthError('unknown_pool', 404);
  const amounts = prizeAmounts(row);
  if (row.status === 'settled') {
    // After settling: the winners as credited, never recomputed.
    const winners = await db.query<{ rank: number; user_id: string; score: number; reached_at: Date; rp_amount: number; credited_at: Date }>(
      `SELECT rank, user_id, score, reached_at, rp_amount, created_at AS credited_at FROM prize_awards WHERE pool_id = $1 ORDER BY rank`,
      [row.id],
    );
    return { ...publicView(row), standings: [], winners: winners.rows, credited_rp: winners.rows.reduce((sum, w) => sum + w.rp_amount, 0) };
  }
  // Before settling: the live leaderboard, with what each place would win if the pool ended now.
  const top = await standings(db, row, Math.max(amounts.length, 20));
  return { ...publicView(row), standings: top.map((s, i) => ({ ...s, prize_rp: amounts[i] ?? 0 })), winners: [], credited_rp: 0 };
}

export const POOL_SORTABLE = ['ends', 'starts', 'total', 'title', 'created'] as const;

export interface PoolListQuery extends ListQuery {
  status?: PoolRow['status'];
  mode?: PoolRow['mode'];
}

/** Prize pools for staff, 25 a page; search by title or sponsor; dates filter the end. */
export async function adminPoolsPaged(db: pg.Pool, query: PoolListQuery) {
  const where = new Where();
  const q = query.q?.trim() ?? '';
  if (q) {
    const text = where.param(`%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
    where.add(`(p.title ILIKE ${text} OR s.name ILIKE ${text})`);
  }
  if (query.status) where.add(`p.status = ${where.param(query.status)}`);
  if (query.mode) where.add(`p.mode = ${where.param(query.mode)}`);
  where.dateRange('p.period_end', query);
  const { page, pageSize, offset } = paging(query);
  const from = `FROM prize_pools p JOIN sponsors s ON s.id = p.sponsor_id ${where.sql()}`;
  const total = await db.query<{ n: number }>(`SELECT count(*)::int AS n ${from}`, where.params);
  const rows = await db.query<PoolRow>(
    `SELECT p.*, s.name AS sponsor_name ${from}
     ${orderBy(query, { ends: 'p.period_end', starts: 'p.period_start', total: 'p.total_rp', title: 'lower(p.title)', created: 'p.created_at' }, { sort: 'ends', dir: 'desc' }, 'p.id')}
     LIMIT ${pageSize} OFFSET ${offset}`,
    where.params,
  );
  return { rows: rows.rows.map(publicView), total: total.rows[0]!.n, page, page_size: pageSize };
}

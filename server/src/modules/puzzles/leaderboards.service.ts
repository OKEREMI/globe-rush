import type { Redis } from 'ioredis';
import type pg from 'pg';
import type { WeeklyRankMethod } from '../config/config.schema.js';
import { getLiveConfig } from '../config/config.service.js';

export type Region = 'country' | 'global';

const TOP_COUNT = 50;
const DAY_MS = 86400000;
const NAME_SQL = `COALESCE(u.display_name, 'Player ' || (1000 + abs(hashtext(u.id::text)) % 9000))`;

export interface BoardRow {
  rank: number;
  user_id: string;
  name: string;
  value: number;
}

export interface BoardQuery {
  userId: string;
  region: Region;
  nowMs: number;
  cacheSeconds?: number;
}

export function utcDateOf(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Monday 00:00 UTC of the week containing nowMs. */
export function weekStartMs(nowMs: number): number {
  const day = Math.floor(nowMs / DAY_MS);
  // 1970-01-01 was a Thursday, so Monday-based weekday is (day + 3) % 7.
  return (day - ((day + 3) % 7)) * DAY_MS;
}

async function viewer(pool: pg.Pool, userId: string) {
  const user = await pool.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [
    userId,
  ]);
  const country = user.rows[0]!.country;
  const live = await getLiveConfig(pool, country);
  return { country, method: live!.config.leaderboards.weekly_method };
}

function dailyRanked(): string {
  return `SELECT row_number() OVER (ORDER BY a.rank_time_ms, a.submitted_at)::int AS rank,
                 a.user_id, ${NAME_SQL} AS name, a.rank_time_ms AS value
          FROM daily_attempts a JOIN users u ON u.id = a.user_id
          WHERE a.date = $1 AND a.status = 'finished' AND u.status = 'active'
            AND ($2::char(2) IS NULL OR u.country = $2)`;
}

/** Offline and boosted rounds never rank. The method is a per-country setting. */
function weeklyRanked(method: WeeklyRankMethod): string {
  const aggregate =
    method === 'best_round'
      ? `SELECT DISTINCT ON (user_id) user_id, server_score AS value, server_received_at AS reached
         FROM eligible ORDER BY user_id, server_score DESC, server_received_at`
      : `SELECT user_id, SUM(server_score)::int AS value, MAX(server_received_at) AS reached
         FROM eligible GROUP BY user_id`;
  return `WITH eligible AS (
            -- A continued round ranks with its score at Game Over (decision G24).
            SELECT user_id, COALESCE(ranked_score, server_score) AS server_score, server_received_at
            FROM rounds
            WHERE status = 'verified' AND NOT played_offline AND boosts_used = '[]'::jsonb
              AND mode = 'quick' AND server_received_at >= $1 AND server_received_at < $3
          ), totals AS (${aggregate})
          SELECT row_number() OVER (ORDER BY t.value DESC, t.reached)::int AS rank,
                 t.user_id, ${NAME_SQL} AS name, t.value
          FROM totals t JOIN users u ON u.id = t.user_id
          WHERE u.status = 'active' AND ($2::char(2) IS NULL OR u.country = $2)`;
}

async function top(
  pool: pg.Pool,
  redis: Redis,
  input: { key: string; sql: string; params: unknown[]; cacheSeconds: number },
): Promise<BoardRow[]> {
  if (input.cacheSeconds > 0) {
    const cached = await redis.get(input.key);
    if (cached) return JSON.parse(cached) as BoardRow[];
  }
  const result = await pool.query<BoardRow>(
    `SELECT * FROM (${input.sql}) ranked WHERE rank <= ${TOP_COUNT} ORDER BY rank`,
    input.params,
  );
  if (input.cacheSeconds > 0) {
    await redis.set(input.key, JSON.stringify(result.rows), 'EX', input.cacheSeconds);
  }
  return result.rows;
}

async function own(pool: pg.Pool, sql: string, params: unknown[], userId: string) {
  const position = params.length + 1;
  const result = await pool.query<BoardRow>(
    `SELECT * FROM (${sql}) ranked WHERE user_id = $${position}`,
    [...params, userId],
  );
  return result.rows[0] ?? null;
}

function present(rows: BoardRow[], you: BoardRow | null, userId: string) {
  return {
    entries: rows.map((r) => ({
      rank: r.rank,
      name: r.name,
      value: r.value,
      is_you: r.user_id === userId,
    })),
    you: you ? { rank: you.rank, value: you.value } : null,
  };
}

/** Always computed from stored results; Redis only reuses a recent answer. */
export async function dailyBoard(pool: pg.Pool, redis: Redis, query: BoardQuery) {
  const { country } = await viewer(pool, query.userId);
  const date = utcDateOf(query.nowMs);
  const scope = query.region === 'global' ? null : country;
  const params = [date, scope];
  const sql = dailyRanked();
  const rows = await top(pool, redis, {
    key: `lb:daily:${date}:${scope ?? 'global'}`,
    sql,
    params,
    cacheSeconds: query.cacheSeconds ?? 15,
  });
  return {
    board: 'daily',
    region: query.region,
    country,
    ...present(rows, await own(pool, sql, params, query.userId), query.userId),
  };
}

function weekRange(nowMs: number): [Date, Date] {
  const start = weekStartMs(nowMs);
  return [new Date(start), new Date(start + 7 * DAY_MS)];
}

export async function weeklyBoard(pool: pg.Pool, redis: Redis, query: BoardQuery) {
  const { country, method } = await viewer(pool, query.userId);
  const [start, end] = weekRange(query.nowMs);
  const scope = query.region === 'global' ? null : country;
  const params = [start, scope, end];
  const sql = weeklyRanked(method);
  const rows = await top(pool, redis, {
    key: `lb:weekly:${method}:${start.toISOString()}:${scope ?? 'global'}`,
    sql,
    params,
    cacheSeconds: query.cacheSeconds ?? 15,
  });
  return {
    board: 'weekly',
    region: query.region,
    country,
    method,
    ...present(rows, await own(pool, sql, params, query.userId), query.userId),
  };
}

export async function weeklyRankOf(
  pool: pg.Pool,
  userId: string,
  nowMs: number,
): Promise<number | null> {
  const { country, method } = await viewer(pool, userId);
  const [start, end] = weekRange(nowMs);
  return (await own(pool, weeklyRanked(method), [start, country, end], userId))?.rank ?? null;
}

export async function dailyRankOf(
  pool: pg.Pool,
  userId: string,
  nowMs: number,
): Promise<number | null> {
  const { country } = await viewer(pool, userId);
  return (await own(pool, dailyRanked(), [utcDateOf(nowMs), country], userId))?.rank ?? null;
}

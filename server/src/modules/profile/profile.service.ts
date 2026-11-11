import { playerReview } from '../risk/risk.service.js';
import type pg from 'pg';
import { AuthError } from '../auth/auth.errors.js';
import { decryptPhone } from '../auth/phone.js';
import { getBalance } from '../ledger/ledger.service.js';
import { streakFor, visibleStreak } from '../puzzles/daily.service.js';
import { dailyRankOf, utcDateOf } from '../puzzles/leaderboards.service.js';
import { latestRules, SUPPORTED_GENERATOR } from '../puzzles/rules.service.js';
import { PUZZLE_TYPES } from '../puzzles/rules.types.js';
import { levelForRating } from '../puzzles/scoring.js';
import { configForUser } from '../puzzles/rounds.service.js';
import { openWithdrawals, toKobo } from '../payouts/withdrawals.service.js';
import { livePools } from '../prizes/prizes.service.js';
import { cleanName, isAcceptableName } from './display-name.js';
import { levelFor } from './level.js';

interface UserRow {
  name: string;
  phone_encrypted: string | null;
  status: string;
  wallet_frozen: boolean;
  is_adult: boolean;
  age_set: boolean;
  created_at: Date;
}

async function readUser(pool: pg.Pool, userId: string, nowMs: number): Promise<UserRow> {
  const result = await pool.query<UserRow>(
    `SELECT COALESCE(display_name, 'Player ' || (1000 + abs(hashtext(id::text)) % 9000)) AS name,
            phone_encrypted, status, wallet_frozen_at IS NOT NULL AS wallet_frozen,
            COALESCE(adult_from <= $2::date, false) AS is_adult,
            birth_year IS NOT NULL AS age_set, created_at
     FROM users WHERE id = $1`,
    [userId, utcDateOf(nowMs)],
  );
  return result.rows[0]!;
}

async function perTypeStats(pool: pg.Pool, userId: string) {
  const { rules } = await latestRules(pool, SUPPORTED_GENERATOR);
  const ratings = await pool.query<{ puzzle_type: string; rating_x100: number }>(
    'SELECT puzzle_type, rating_x100 FROM skill_ratings WHERE user_id = $1',
    [userId],
  );
  const bests = await pool.query<{ puzzle_type: string; best: number }>(
    `SELECT puzzle_type, MAX(server_score) AS best FROM rounds
     WHERE user_id = $1 AND status = 'verified' GROUP BY puzzle_type`,
    [userId],
  );
  return PUZZLE_TYPES.map((type) => ({
    type,
    level: levelForRating(
      rules,
      ratings.rows.find((r) => r.puzzle_type === type)?.rating_x100 ?? rules.rating.start_x100,
    ),
    best: bests.rows.find((r) => r.puzzle_type === type)?.best ?? 0,
  }));
}

async function roundsPlayed(pool: pg.Pool, userId: string): Promise<number> {
  const result = await pool.query<{ total: number }>(
    `SELECT (SELECT COUNT(*) FROM rounds WHERE user_id = $1 AND status = 'verified')::int
          + (SELECT COUNT(*) FROM daily_attempts WHERE user_id = $1 AND status = 'finished')::int AS total`,
    [userId],
  );
  return result.rows[0]!.total;
}

function localHour(nowMs: number, timezone: string): number {
  const text = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(nowMs));
  return Number(text);
}

/** Everything Home and Profile show, decided on the server. */
export async function homeFor(
  pool: pg.Pool,
  input: { userId: string; nowMs: number; phoneKey: Buffer },
) {
  const { userId, nowMs } = input;
  const config = await configForUser(pool, userId);
  const user = await readUser(pool, userId, nowMs);
  const xp = await getBalance(pool, userId, 'XP');
  const progress = levelFor(xp.available + xp.pending, config.rewards.level_curve ?? []);
  const wallet = user.is_adult ? await getBalance(pool, userId, 'RP') : null;
  const phone = user.phone_encrypted ? decryptPhone(input.phoneKey, user.phone_encrypted) : '';
  return {
    display_name: user.name,
    phone_last4: phone.slice(-4),
    is_adult: user.is_adult,
    status: user.status,
    wallet_frozen: user.wallet_frozen,
    local_hour: localHour(nowMs, config.timezone),
    /** For the invite pop-up's "not in the first 2 days" rule (E10). */
    joined_at: user.created_at,
    xp_total: xp.available + xp.pending,
    ...progress,
    streak: visibleStreak(await streakFor(pool, userId), utcDateOf(nowMs)),
    rounds_played: await roundsPlayed(pool, userId),
    wallet,
    rank_today: await dailyRankOf(pool, userId, nowMs),
    per_type: await perTypeStats(pool, userId),
  };
}

/** Under-18s have no wallet, so there is nothing to return. */
/** The capped reasons (E5) whose credits count toward today's 300 RP. */
const CAPPED = ['round', 'streak', 'challenge', 'offer', 'sponsor_view'];

export async function walletFor(pool: pg.Pool, input: { userId: string; nowMs: number }) {
  const user = await readUser(pool, input.userId, input.nowMs);
  if (!user.is_adult) throw new AuthError('not_available', 403);
  const config = await configForUser(pool, input.userId);
  const next = await pool.query<{ next: Date | null }>(
    `SELECT MIN(available_at) AS next FROM ledger_entries
     WHERE user_id = $1 AND currency = 'RP' AND amount > 0 AND available_at > clock_timestamp()`,
    [input.userId],
  );
  const today = await pool.query<{ earned: string | null }>(
    `SELECT SUM(amount) AS earned FROM ledger_entries
     WHERE user_id = $1 AND currency = 'RP' AND amount > 0 AND reason = ANY($2)
       AND (created_at AT TIME ZONE $3)::date = (to_timestamp($4 / 1000.0) AT TIME ZONE $3)::date`,
    [input.userId, CAPPED, config.timezone, input.nowMs],
  );
  const balance = await getBalance(pool, input.userId, 'RP');
  const open = await openWithdrawals(pool, input.userId);
  const dayMs = config.review_window_hours * 3600_000;
  // The earliest an open withdrawal can go out: after its hold, or about a day of review.
  const nextPayout = open
    .map((w) => Math.max(w.hold_until?.getTime() ?? 0, w.created_at.getTime() + dayMs))
    .sort((a, b) => a - b)[0];
  return {
    ...balance,
    next_release_at: next.rows[0]!.next,
    frozen: user.wallet_frozen || user.status === 'frozen',
    /** Null while the country's RP rate is still TBD. */
    available_kobo: toKobo(config, balance.available),
    today_rp: Number(today.rows[0]!.earned ?? 0),
    daily_rp_cap: config.daily_rp_cap,
    next_payout_at: nextPayout === undefined ? null : new Date(nextPayout),
    open_withdrawals: open,
    payout_methods: {
      bank: { min_kobo: config.min_payout.bank, fee_kobo: config.payout_fees_kobo.bank },
      airtime: { min_kobo: config.min_payout.airtime, fee_kobo: config.payout_fees_kobo.airtime },
    },
    rate: config.rp_to_minor_unit_rate,
    /** Only whether something is being reviewed and how much RP waits, never why (M6). */
    review: await playerReview(pool, input.userId),
    /** Sponsor prize pools with their amounts (M5 wallet note). */
    prize_pools: (await livePools(pool, input)).pools.map((p) => ({
      id: p.id,
      sponsor: p.sponsor,
      title: p.title,
      total_rp: p.total_rp,
      period_start: p.period_start,
      period_end: p.period_end,
    })),
  };
}

/** Wallet history: RP rows, newest first, with withdrawal status where there is one. */
export async function walletActivity(pool: pg.Pool, input: { userId: string; before?: string; limit?: number }) {
  const result = await pool.query(
    `SELECT l.id, l.amount::int AS amount, l.reason, l.ref_type, l.created_at, l.available_at,
            w.status AS withdrawal_status, w.method AS withdrawal_method
     FROM ledger_entries l
     LEFT JOIN withdrawals w ON l.ref_type = 'withdrawal' AND w.id::text = l.ref_id
     WHERE l.user_id = $1 AND l.currency = 'RP' AND ($2::timestamptz IS NULL OR l.created_at < $2)
     ORDER BY l.created_at DESC, l.id DESC LIMIT $3`,
    [input.userId, input.before ?? null, Math.min(input.limit ?? 30, 100)],
  );
  return { items: result.rows };
}

export interface Settings {
  large_text: boolean;
  calm_mode: boolean;
  sound: boolean;
  haptics: boolean;
  music: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  large_text: false,
  calm_mode: false,
  sound: true,
  haptics: true,
  music: true,
};

export async function readSettings(pool: pg.Pool, userId: string): Promise<Settings> {
  const result = await pool.query<Settings>(
    'SELECT large_text, calm_mode, sound, haptics, music FROM user_settings WHERE user_id = $1',
    [userId],
  );
  return result.rows[0] ?? DEFAULT_SETTINGS;
}

export async function saveSettings(
  pool: pg.Pool,
  userId: string,
  changes: Partial<Settings>,
): Promise<Settings> {
  const merged = { ...(await readSettings(pool, userId)), ...changes };
  await pool.query(
    `INSERT INTO user_settings (user_id, large_text, calm_mode, sound, haptics, music)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id) DO UPDATE
       SET large_text = EXCLUDED.large_text, calm_mode = EXCLUDED.calm_mode,
           sound = EXCLUDED.sound, haptics = EXCLUDED.haptics,
           music = EXCLUDED.music, updated_at = now()`,
    [userId, merged.large_text, merged.calm_mode, merged.sound, merged.haptics, merged.music],
  );
  return merged;
}

export async function setDisplayName(pool: pg.Pool, userId: string, raw: string): Promise<string> {
  const config = await configForUser(pool, userId);
  const name = cleanName(raw);
  if (!isAcceptableName(name, config.display_names)) throw new AuthError('name_not_allowed', 400);
  await pool.query('UPDATE users SET display_name = $2 WHERE id = $1', [userId, name]);
  return name;
}

export interface AnalyticsEvent {
  name: string;
  at_ms: number;
  props?: Record<string, string | number>;
}

export async function recordEvents(
  pool: pg.Pool,
  userId: string,
  events: AnalyticsEvent[],
): Promise<number> {
  // Respect consent: only players who accepted the Privacy Policy are counted.
  const consent = await pool.query(`SELECT 1 FROM user_consents WHERE user_id = $1 AND document = 'privacy'`, [userId]);
  if (!consent.rowCount) return 0;
  for (const event of events) {
    await pool.query(
      'INSERT INTO analytics_events (user_id, name, props, client_at) VALUES ($1, $2, $3, $4)',
      [userId, event.name, event.props ?? {}, new Date(event.at_ms)],
    );
  }
  return events.length;
}


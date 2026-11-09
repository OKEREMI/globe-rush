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
import { cleanName, isAcceptableName } from './display-name.js';
import { levelFor } from './level.js';

interface UserRow {
  name: string;
  phone_encrypted: string | null;
  status: string;
  wallet_frozen: boolean;
  is_adult: boolean;
  age_set: boolean;
}

async function readUser(pool: pg.Pool, userId: string, nowMs: number): Promise<UserRow> {
  const result = await pool.query<UserRow>(
    `SELECT COALESCE(display_name, 'Player ' || (1000 + abs(hashtext(id::text)) % 9000)) AS name,
            phone_encrypted, status, wallet_frozen_at IS NOT NULL AS wallet_frozen,
            COALESCE(adult_from <= $2::date, false) AS is_adult,
            birth_year IS NOT NULL AS age_set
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
export async function walletFor(pool: pg.Pool, input: { userId: string; nowMs: number }) {
  const user = await readUser(pool, input.userId, input.nowMs);
  if (!user.is_adult) throw new AuthError('not_available', 403);
  const next = await pool.query<{ next: Date | null }>(
    `SELECT MIN(available_at) AS next FROM ledger_entries
     WHERE user_id = $1 AND currency = 'RP' AND amount > 0 AND available_at > clock_timestamp()`,
    [input.userId],
  );
  return {
    ...(await getBalance(pool, input.userId, 'RP')),
    next_release_at: next.rows[0]!.next,
    frozen: user.wallet_frozen || user.status === 'frozen',
  };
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
): Promise<void> {
  for (const event of events) {
    await pool.query(
      'INSERT INTO analytics_events (user_id, name, props, client_at) VALUES ($1, $2, $3, $4)',
      [userId, event.name, event.props ?? {}, new Date(event.at_ms)],
    );
  }
}


import { randomInt } from 'node:crypto';
import type pg from 'pg';
import type { CountryConfig } from '../config/config.schema.js';
import { toCreditPolicy } from '../config/config.service.js';
import { creditInTransaction } from '../ledger/ledger.service.js';

type Db = pg.Pool | pg.PoolClient;

export interface ChallengeEvent {
  rounds: number;
  correct: number;
  bestCombo: number;
  stars: number;
  finishedDaily: boolean;
}

interface Challenge {
  key: string;
  target: number;
}

/** Challenges reset at the country's local midnight, not at 00:00 UTC. */
export function localDate(nowMs: number, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(nowMs));
}

function pickChallenges(config: CountryConfig): Challenge[] {
  const pool = config.challenge_pool.slice();
  const chosen: Challenge[] = [];
  while (chosen.length < config.challenges_per_day && pool.length > 0) {
    chosen.push(pool.splice(randomInt(pool.length), 1)[0]!);
  }
  return chosen;
}

/** The first caller of the day picks them; everyone in the country then shares them. */
async function todaysChallenges(
  db: Db,
  country: string,
  date: string,
  config: CountryConfig,
): Promise<Challenge[]> {
  if (config.challenges_per_day === 0) return [];
  await db.query(
    `INSERT INTO daily_challenges (country, local_date, challenges) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [country, date, JSON.stringify(pickChallenges(config))],
  );
  const result = await db.query<{ challenges: Challenge[] }>(
    'SELECT challenges FROM daily_challenges WHERE country = $1 AND local_date = $2',
    [country, date],
  );
  return result.rows[0]!.challenges;
}

async function countryOf(db: Db, userId: string): Promise<string> {
  const result = await db.query<{ country: string }>('SELECT country FROM users WHERE id = $1', [
    userId,
  ]);
  return result.rows[0]!.country;
}

function nextProgress(key: string, current: number, event: ChallengeEvent): number {
  switch (key) {
    case 'play_rounds':
      return current + event.rounds;
    case 'correct_answers':
      return current + event.correct;
    case 'reach_combo':
      return Math.max(current, event.bestCombo);
    case 'star_round':
      return Math.max(current, event.stars);
    case 'finish_daily':
      return current + (event.finishedDaily ? 1 : 0);
    default:
      return current;
  }
}

/** XP always; RP only for an active adult, so no RP row is ever attempted otherwise. */
export async function canEarnRp(client: pg.PoolClient, userId: string, nowMs: number) {
  const result = await client.query<{ eligible: boolean }>(
    `SELECT status = 'active' AND COALESCE(adult_from <= $2::date, false) AS eligible
     FROM users WHERE id = $1`,
    [userId, new Date(nowMs).toISOString().slice(0, 10)],
  );
  return result.rows[0]!.eligible;
}

async function payChallenge(
  client: pg.PoolClient,
  input: { userId: string; config: CountryConfig; date: string; key: string; nowMs: number },
): Promise<void> {
  const { userId, config, date, key } = input;
  const refId = `${userId}:${date}:${key}`;
  const shared = { userId, reason: 'challenge', refType: 'challenge', refId, policy: toCreditPolicy(config) } as const;
  const { challenge_xp, challenge_rp } = config.rewards;
  if (challenge_xp) {
    await creditInTransaction(client, { ...shared, currency: 'XP', amount: challenge_xp });
  }
  if (challenge_rp && (await canEarnRp(client, userId, input.nowMs))) {
    await creditInTransaction(client, { ...shared, currency: 'RP', amount: challenge_rp });
  }
}

/** Runs inside the caller's transaction, so progress and pay stand or fall with the round. */
export async function advanceChallenges(
  client: pg.PoolClient,
  input: { userId: string; config: CountryConfig; nowMs: number; event: ChallengeEvent },
): Promise<void> {
  const { userId, config, nowMs, event } = input;
  const date = localDate(nowMs, config.timezone);
  const challenges = await todaysChallenges(client, await countryOf(client, userId), date, config);
  for (const { key, target } of challenges) {
    const existing = await client.query<{ progress: number; completed_at: Date | null }>(
      `SELECT progress, completed_at FROM challenge_progress
       WHERE user_id = $1 AND local_date = $2 AND challenge_key = $3 FOR UPDATE`,
      [userId, date, key],
    );
    const row = existing.rows[0];
    if (row?.completed_at) continue;
    const progress = nextProgress(key, row?.progress ?? 0, event);
    const done = progress >= target;
    await client.query(
      `INSERT INTO challenge_progress (user_id, local_date, challenge_key, progress, target, completed_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $6 THEN now() END)
       ON CONFLICT (user_id, local_date, challenge_key) DO UPDATE
         SET progress = EXCLUDED.progress, completed_at = EXCLUDED.completed_at`,
      [userId, date, key, progress, target, done],
    );
    if (done) await payChallenge(client, { userId, config, date, key, nowMs });
  }
}

export async function challengesForUser(
  pool: pg.Pool,
  input: { userId: string; config: CountryConfig; nowMs: number },
) {
  const { userId, config, nowMs } = input;
  const date = localDate(nowMs, config.timezone);
  const challenges = await todaysChallenges(pool, await countryOf(pool, userId), date, config);
  const rows = await pool.query<{ challenge_key: string; progress: number; completed_at: Date | null }>(
    'SELECT challenge_key, progress, completed_at FROM challenge_progress WHERE user_id = $1 AND local_date = $2',
    [userId, date],
  );
  const adult = await pool.query<{ eligible: boolean }>(
    `SELECT status = 'active' AND COALESCE(adult_from <= $2::date, false) AS eligible
     FROM users WHERE id = $1`,
    [userId, new Date(nowMs).toISOString().slice(0, 10)],
  );
  const eligible = adult.rows[0]!.eligible;
  return {
    date,
    challenges: challenges.map(({ key, target }) => {
      const row = rows.rows.find((r) => r.challenge_key === key);
      return {
        key,
        target,
        progress: Math.min(target, row?.progress ?? 0),
        completed: Boolean(row?.completed_at),
        xp: config.rewards.challenge_xp ?? 0,
        // The wallet is hidden from under-18s, so RP must not be shown either.
        rp: eligible ? (config.rewards.challenge_rp ?? 0) : 0,
      };
    }),
  };
}

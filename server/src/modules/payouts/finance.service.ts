import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { getLiveConfig } from '../config/config.service.js';
import { actorOf, writeAudit, type Staff } from '../staff/staff.service.js';

// Payouts stay at or below `payout_guardrail_pct` (40) of ad income, month to
// date (Lagos month). Sponsor money is tracked separately (CLAUDE.md).

type Db = pg.Pool | pg.PoolClient;

export interface Guardrail {
  adIncomeKobo: number;
  sponsorKobo: number;
  payoutsKobo: number;
  limitKobo: number;
  pct: number;
}

function monthStart(nowMs: number): string {
  // Nigeria only in v1: the Lagos month (UTC+1, no daylight saving).
  const lagos = new Date(nowMs + 3600_000);
  return `${lagos.toISOString().slice(0, 7)}-01`;
}

export async function guardrail(db: Db, country: string, nowMs: number): Promise<Guardrail> {
  const since = monthStart(nowMs);
  const config = (await getLiveConfig(db, country))?.config;
  const pct = config?.payout_guardrail_pct ?? 0;
  const result = await db.query<{ ad: string | null; sponsor: string | null; payouts: string | null }>(
    `SELECT
       (SELECT SUM(amount_usd_micros::numeric * usd_to_kobo / 1000000) FROM ad_revenue_daily
          WHERE country = $1 AND day >= $2::date) AS ad,
       (SELECT SUM(p.amount_kobo) FROM sponsor_payments p WHERE p.received_on >= $2::date) AS sponsor,
       (SELECT SUM(w.amount_kobo) FROM withdrawals w JOIN users u ON u.id = w.user_id
          WHERE u.country = $1 AND w.status IN ('approved', 'sending', 'sent', 'paid')
            AND w.created_at >= ($2::date - interval '1 hour')) AS payouts`,
    [country, since],
  );
  const row = result.rows[0]!;
  const adIncomeKobo = Math.floor(Number(row.ad ?? 0));
  return {
    adIncomeKobo,
    sponsorKobo: Number(row.sponsor ?? 0),
    payoutsKobo: Number(row.payouts ?? 0),
    limitKobo: Math.floor((adIncomeKobo * pct) / 100),
    pct,
  };
}

/** Staff enter each day's AdMob income (USD) with that day's naira rate (C24). */
export async function recordAdIncome(
  pool: pg.Pool,
  input: { day: string; network: string; country: string; usdMicros: number; usdToKobo: number; staff: Staff },
) {
  return withTransaction(pool, async (client) => {
    const before = await client.query(
      'SELECT amount_usd_micros, usd_to_kobo FROM ad_revenue_daily WHERE day = $1 AND network = $2 AND country = $3',
      [input.day, input.network, input.country],
    );
    await client.query(
      `INSERT INTO ad_revenue_daily (day, network, country, amount_usd_micros, usd_to_kobo, entered_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (day, network, country) DO UPDATE
         SET amount_usd_micros = EXCLUDED.amount_usd_micros, usd_to_kobo = EXCLUDED.usd_to_kobo,
             entered_by = EXCLUDED.entered_by, entered_at = now()`,
      [input.day, input.network, input.country, input.usdMicros, input.usdToKobo, input.staff.id],
    );
    await writeAudit(client, {
      actor: actorOf(input.staff),
      action: 'record',
      entity: 'ad_revenue_daily',
      entityId: `${input.country}:${input.network}:${input.day}`,
      before: before.rows[0],
      after: { amount_usd_micros: input.usdMicros, usd_to_kobo: input.usdToKobo },
    });
    return { day: input.day, network: input.network, country: input.country };
  });
}

export async function recordSponsorPayment(
  pool: pg.Pool,
  input: { sponsorId: string; amountKobo: number; receivedOn: string; reference: string; staff: Staff },
) {
  return withTransaction(pool, async (client) => {
    const result = await client.query<{ id: string }>(
      `INSERT INTO sponsor_payments (sponsor_id, amount_kobo, received_on, reference, entered_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [input.sponsorId, input.amountKobo, input.receivedOn, input.reference, input.staff.id],
    );
    const id = result.rows[0]!.id;
    await writeAudit(client, {
      actor: actorOf(input.staff),
      action: 'record',
      entity: 'sponsor_payment',
      entityId: id,
      after: { sponsor_id: input.sponsorId, amount_kobo: input.amountKobo, reference: input.reference },
    });
    return { id };
  });
}

/** AdMob money, sponsor money and payouts side by side, per day, for the admin console. */
export async function financeSummary(pool: pg.Pool, country: string, nowMs: number) {
  const days = await pool.query(
    `WITH days AS (
       SELECT generate_series((to_timestamp($2 / 1000.0) AT TIME ZONE 'Africa/Lagos')::date - 30,
                              (to_timestamp($2 / 1000.0) AT TIME ZONE 'Africa/Lagos')::date, '1 day')::date AS day
     )
     SELECT d.day::text,
       COALESCE((SELECT SUM(amount_usd_micros::numeric * usd_to_kobo / 1000000) FROM ad_revenue_daily a
                 WHERE a.day = d.day AND a.country = $1), 0)::bigint AS ad_income_kobo,
       COALESCE((SELECT SUM(amount_kobo) FROM sponsor_payments s WHERE s.received_on = d.day), 0)::bigint AS sponsor_kobo,
       COALESCE((SELECT SUM(w.amount_kobo) FROM withdrawals w JOIN users u ON u.id = w.user_id
                 WHERE u.country = $1 AND w.status = 'paid'
                   AND (w.updated_at AT TIME ZONE 'Africa/Lagos')::date = d.day), 0)::bigint AS payouts_kobo
     FROM days d ORDER BY d.day DESC`,
    [country, nowMs],
  );
  return { month: await guardrail(pool, country, nowMs), days: days.rows };
}

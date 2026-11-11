import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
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

interface AdIncomeInput {
  day: string;
  network: string;
  country: string;
  usdMicros: number;
  usdToKobo: number;
  staff: Staff;
}

const AD_INCOME_KEY = 'day = $1 AND network = $2 AND country = $3';

/**
 * Staff enter each day's AdMob income (USD) with that day's naira rate (C24).
 * A day can be added once; a wrong figure is fixed with `editAdIncome`, so
 * nothing is overwritten by accident.
 */
export async function recordAdIncome(pool: pg.Pool, input: AdIncomeInput) {
  return withTransaction(pool, async (client) => {
    const inserted = await client.query(
      `INSERT INTO ad_revenue_daily (day, network, country, amount_usd_micros, usd_to_kobo, entered_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (day, network, country) DO NOTHING`,
      [input.day, input.network, input.country, input.usdMicros, input.usdToKobo, input.staff.id],
    );
    if (inserted.rowCount === 0) throw new AuthError('already_recorded', 409);
    await writeAudit(client, {
      actor: actorOf(input.staff),
      action: 'record',
      entity: 'ad_revenue_daily',
      entityId: `${input.country}:${input.network}:${input.day}`,
      after: { amount_usd_micros: input.usdMicros, usd_to_kobo: input.usdToKobo },
    });
    return { day: input.day, network: input.network, country: input.country };
  });
}

/** Corrects a day's entry. The old and new figures and the reason go in the audit log. */
export async function editAdIncome(pool: pg.Pool, input: AdIncomeInput & { reason: string }) {
  const reason = input.reason.trim();
  if (reason.length < 5) throw new AuthError('reason_required', 400);
  return withTransaction(pool, async (client) => {
    const before = await client.query<{ amount_usd_micros: string; usd_to_kobo: number }>(
      `SELECT amount_usd_micros, usd_to_kobo FROM ad_revenue_daily WHERE ${AD_INCOME_KEY} FOR UPDATE`,
      [input.day, input.network, input.country],
    );
    const old = before.rows[0];
    if (!old) throw new AuthError('no_entry_for_day', 404);
    await client.query(
      `UPDATE ad_revenue_daily SET amount_usd_micros = $4, usd_to_kobo = $5, entered_by = $6, entered_at = now()
       WHERE ${AD_INCOME_KEY}`,
      [input.day, input.network, input.country, input.usdMicros, input.usdToKobo, input.staff.id],
    );
    await writeAudit(client, {
      actor: actorOf(input.staff),
      action: 'edit',
      entity: 'ad_revenue_daily',
      entityId: `${input.country}:${input.network}:${input.day}`,
      before: { amount_usd_micros: Number(old.amount_usd_micros), usd_to_kobo: old.usd_to_kobo },
      after: { amount_usd_micros: input.usdMicros, usd_to_kobo: input.usdToKobo, reason },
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
/** Days shown on the Money page: the last 31 by default, at most a year at once. */
export function financeRange(nowMs: number, range: { from?: string; to?: string } = {}): { from: string; to: string } {
  const lagosToday = new Date(nowMs + 3600_000).toISOString().slice(0, 10);
  const to = range.to ?? lagosToday;
  const toMs = Date.parse(`${to}T00:00:00Z`);
  let from = range.from ?? new Date(toMs - 30 * 86400_000).toISOString().slice(0, 10);
  if (Date.parse(`${from}T00:00:00Z`) > toMs) throw new AuthError('bad_period', 400);
  if (toMs - Date.parse(`${from}T00:00:00Z`) > 365 * 86400_000) from = new Date(toMs - 365 * 86400_000).toISOString().slice(0, 10);
  return { from, to };
}

export async function financeSummary(pool: pg.Pool, country: string, nowMs: number, range: { from?: string; to?: string } = {}) {
  const { from, to } = financeRange(nowMs, range);
  const days = await pool.query(
    `WITH days AS (
       SELECT generate_series($2::date, $3::date, '1 day')::date AS day
     )
     SELECT d.day::text,
       COALESCE((SELECT SUM(amount_usd_micros::numeric * usd_to_kobo / 1000000) FROM ad_revenue_daily a
                 WHERE a.day = d.day AND a.country = $1), 0)::bigint AS ad_income_kobo,
       (SELECT amount_usd_micros FROM ad_revenue_daily a
          WHERE a.day = d.day AND a.country = $1 AND a.network = 'admob')::bigint AS admob_usd_micros,
       (SELECT usd_to_kobo FROM ad_revenue_daily a
          WHERE a.day = d.day AND a.country = $1 AND a.network = 'admob') AS admob_usd_to_kobo,
       COALESCE((SELECT SUM(amount_kobo) FROM sponsor_payments s WHERE s.received_on = d.day), 0)::bigint AS sponsor_kobo,
       COALESCE((SELECT SUM(w.amount_kobo) FROM withdrawals w JOIN users u ON u.id = w.user_id
                 WHERE u.country = $1 AND w.status = 'paid'
                   AND (w.updated_at AT TIME ZONE 'Africa/Lagos')::date = d.day), 0)::bigint AS payouts_kobo
     FROM days d ORDER BY d.day DESC`,
    [country, from, to],
  );
  const rows = days.rows.map((d) => ({
    ...d,
    admob_usd_micros: d.admob_usd_micros === null ? null : Number(d.admob_usd_micros),
  }));
  return { month: await guardrail(pool, country, nowMs), days: rows, from, to };
}

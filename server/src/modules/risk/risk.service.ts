import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { AuthError } from '../auth/auth.errors.js';
import type { CountryConfig } from '../config/config.schema.js';
import { configForUser } from '../config/config.service.js';
import { creditWithheldInTransaction } from '../ledger/ledger.service.js';
import { writeAudit } from '../staff/staff.service.js';

// Fair play (M6, prompt 12). A player's risk score is built from their open
// flags, each weighted in remote config. Automatic actions are only:
//   hold  (score >= hold_score):  withdrawals and prize places wait for review;
//   pause (score >= pause_score): RP is withheld (play and XP go on).
// Nobody is banned automatically; a person always decides. Players never see
// the reasons or the word "cheat", only calm wording such as "being reviewed".

type Db = pg.Pool | pg.PoolClient;
export type RiskState = 'ok' | 'hold' | 'pause';
type RiskConfig = CountryConfig['risk'];

export interface ScorePart {
  signal: string;
  weight: number;
  flags: number;
  network: boolean;
}

export interface RiskScore {
  score: number;
  state: RiskState;
  /** Points from signals that can act on their own (not network signals). */
  strong: number;
  /** Points from network signals, after the cap. */
  network: number;
  parts: ScorePart[];
}

export function weightOf(config: RiskConfig, signal: string): number {
  return config.weights[signal] ?? config.weights.default;
}

/**
 * The score from a player's open flags: each kind of signal counts once.
 * Network signals add at most network_cap, and a player is held or paused
 * only when at least one other signal is open: in Nigeria many people share
 * one public address (carrier NAT), so the network alone must never act.
 */
export function scoreFlags(config: RiskConfig, signals: string[]): RiskScore {
  const counts = new Map<string, number>();
  for (const signal of signals) counts.set(signal, (counts.get(signal) ?? 0) + 1);
  const parts: ScorePart[] = [...counts].map(([signal, flags]) => ({
    signal,
    flags,
    weight: weightOf(config, signal),
    network: config.network_signals.includes(signal),
  }));
  const strong = parts.filter((p) => !p.network).reduce((sum, p) => sum + p.weight, 0);
  const network = Math.min(config.network_cap, parts.filter((p) => p.network).reduce((sum, p) => sum + p.weight, 0));
  const score = Math.min(100, strong + network);
  let state: RiskState = 'ok';
  if (strong > 0 && score >= config.pause_score) state = 'pause';
  else if (strong > 0 && score >= config.hold_score) state = 'hold';
  return { score, state, strong, network, parts: parts.sort((a, b) => b.weight - a.weight) };
}

/** Works the score out again and saves it when it changed, with what caused it. */
export async function recalculateRisk(db: Db, userId: string, trigger: string): Promise<RiskScore & { changed: boolean }> {
  const config = (await configForUser(db, userId)).risk;
  const open = await db.query<{ signal: string }>(`SELECT signal FROM risk_flags WHERE user_id = $1 AND resolved_at IS NULL`, [userId]);
  const result = scoreFlags(config, open.rows.map((row) => row.signal));
  const before = await db.query<{ risk_score: number; risk_state: RiskState }>(
    'SELECT risk_score, risk_state FROM users WHERE id = $1',
    [userId],
  );
  const old = before.rows[0];
  if (!old) throw new AuthError('unknown_user', 404);
  const changed = old.risk_score !== result.score || old.risk_state !== result.state;
  if (changed) {
    await db.query('UPDATE users SET risk_score = $2, risk_state = $3, risk_updated_at = now() WHERE id = $1', [
      userId,
      result.score,
      result.state,
    ]);
    await db.query(
      `INSERT INTO risk_score_changes (user_id, old_score, new_score, old_state, new_state, trigger) VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, old.risk_score, result.score, old.risk_state, result.state, trigger],
    );
  }
  return { ...result, changed };
}

/**
 * Raises a flag with the plain reasons a reviewer will read, then updates the
 * score. Never shown to the player.
 */
export async function raiseFlag(
  db: Db,
  input: { userId: string; signal: string; reasons: string[]; details?: object },
): Promise<RiskScore> {
  const config = (await configForUser(db, input.userId)).risk;
  await db.query(`INSERT INTO risk_flags (user_id, signal, score, details, reasons) VALUES ($1, $2, $3, $4, $5)`, [
    input.userId,
    input.signal,
    weightOf(config, input.signal),
    JSON.stringify(input.details ?? {}),
    input.reasons,
  ]);
  return recalculateRisk(db, input.userId, `flag:${input.signal}`);
}

/** Raises a flag unless the same kind is already open (one flag per open problem). */
export async function raiseFlagOnce(
  db: Db,
  input: { userId: string; signal: string; reasons: string[]; details?: object },
): Promise<RiskScore | null> {
  const open = await db.query('SELECT 1 FROM risk_flags WHERE user_id = $1 AND signal = $2 AND resolved_at IS NULL', [input.userId, input.signal]);
  if (open.rowCount) return null;
  return raiseFlag(db, input);
}

export interface Reviewer {
  id: string;
  email: string;
}

/**
 * A reviewer clears a player after checking (a false positive): every open
 * flag is resolved, the score goes back to what remains, and any withheld RP
 * is credited once, under its original reference. Audited.
 */
export async function clearPlayer(pool: pg.Pool, input: { userId: string; reviewer: Reviewer; reason: string; nowMs?: number }) {
  const reason = input.reason.trim();
  if (reason.length < 5) throw new AuthError('reason_required', 400);
  const actor = `staff:${input.reviewer.email}`;
  return withTransaction(pool, async (client) => {
    await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [input.userId]);
    const resolved = await client.query<{ id: string }>(
      `UPDATE risk_flags SET resolved_by = $2, resolved_at = now() WHERE user_id = $1 AND resolved_at IS NULL RETURNING id`,
      [input.userId, actor],
    );
    const score = await recalculateRisk(client, input.userId, 'cleared_by_reviewer');
    const paid = await releaseWithheld(client, { userId: input.userId, actor, reason });
    await writeAudit(client, {
      actor,
      action: 'risk_clear',
      entity: 'user',
      entityId: input.userId,
      after: { reason, flags_resolved: resolved.rowCount, withheld_credited_rp: paid.rp, withheld_credited: paid.count, score: score.score },
    });
    return { flags_resolved: resolved.rowCount ?? 0, withheld_credited_rp: paid.rp, score: score.score, state: score.state };
  });
}

/** Credits every pending withheld credit once (after a clear). */
async function releaseWithheld(client: pg.PoolClient, input: { userId: string; actor: string; reason: string }) {
  const pending = await client.query<WithheldRow>(
    `SELECT * FROM withheld_credits WHERE user_id = $1 AND status = 'pending' ORDER BY created_at FOR UPDATE`,
    [input.userId],
  );
  let rp = 0;
  for (const row of pending.rows) {
    const entryId = await creditWithheldInTransaction(client, row);
    await client.query(
      `UPDATE withheld_credits SET status = 'credited', ledger_entry_id = $2, decided_by = $3, decision_reason = $4, decided_at = now() WHERE id = $1`,
      [row.id, entryId, input.actor, input.reason],
    );
    if (entryId) rp += row.amount;
  }
  return { count: pending.rows.length, rp };
}

export interface WithheldRow {
  id: string;
  user_id: string;
  amount: number;
  reason: string;
  ref_type: string;
  ref_id: string;
  review_hours: number;
}

/**
 * A reviewer decides withheld RP should not be paid (for example a confirmed
 * device farm): it is dropped, with a reason, and never reaches the ledger.
 */
export async function dropWithheld(pool: pg.Pool, input: { userId: string; reviewer: Reviewer; reason: string }) {
  const reason = input.reason.trim();
  if (reason.length < 5) throw new AuthError('reason_required', 400);
  const actor = `staff:${input.reviewer.email}`;
  return withTransaction(pool, async (client) => {
    const dropped = await client.query<{ amount: number }>(
      `UPDATE withheld_credits SET status = 'dropped', decided_by = $2, decision_reason = $3, decided_at = now()
       WHERE user_id = $1 AND status = 'pending' RETURNING amount`,
      [input.userId, actor, reason],
    );
    const rp = dropped.rows.reduce((sum, row) => sum + row.amount, 0);
    await writeAudit(client, { actor, action: 'risk_drop_withheld', entity: 'user', entityId: input.userId, after: { reason, dropped: dropped.rowCount, rp } });
    return { dropped: dropped.rowCount ?? 0, rp };
  });
}

/** What a reviewer sees: the score, how it was built, the reasons and the withheld RP. */
export async function riskDetails(db: Db, userId: string) {
  const config = (await configForUser(db, userId)).risk;
  const flags = await db.query(
    `SELECT id, signal, score, reasons, details, created_at, resolved_by, resolved_at FROM risk_flags WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId],
  );
  const open = flags.rows.filter((f) => !f.resolved_at).map((f) => f.signal as string);
  const withheld = await db.query(
    `SELECT id, amount, reason, ref_type, status, decided_by, decision_reason, decided_at, created_at FROM withheld_credits WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId],
  );
  const changes = await db.query(
    `SELECT old_score, new_score, old_state, new_state, trigger, at FROM risk_score_changes WHERE user_id = $1 ORDER BY at DESC LIMIT 50`,
    [userId],
  );
  return {
    ...scoreFlags(config, open),
    thresholds: { hold: config.hold_score, pause: config.pause_score, network_cap: config.network_cap },
    flags: flags.rows,
    withheld: withheld.rows,
    withheld_pending_rp: withheld.rows.filter((w) => w.status === 'pending').reduce((sum, w) => sum + Number(w.amount), 0),
    changes: changes.rows,
  };
}

/** For the player: only whether something is being reviewed, never why. */
export async function playerReview(db: Db, userId: string) {
  const row = await db.query<{ risk_state: RiskState; on_hold_rp: string | null }>(
    `SELECT u.risk_state, (SELECT SUM(amount) FROM withheld_credits w WHERE w.user_id = u.id AND w.status = 'pending') AS on_hold_rp
     FROM users u WHERE u.id = $1`,
    [userId],
  );
  const r = row.rows[0];
  return { under_review: (r?.risk_state ?? 'ok') !== 'ok', on_hold_rp: Number(r?.on_hold_rp ?? 0) };
}

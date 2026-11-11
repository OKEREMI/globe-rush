import { isIPv4, isIPv6 } from 'node:net';
import type pg from 'pg';
import { keyedHash } from '../auth/phone.js';
import { configForUser } from '../config/config.service.js';
import { raiseFlagOnce } from './risk.service.js';

// Network records (M6 step 3, owner 2026-11-11): only keyed hashes of the
// address and of its neighbourhood (IPv4 /24, IPv6 /48), kept 90 days, never
// the address itself. Network signals are weak: in Nigeria many mobile users
// share one public address (carrier NAT), so they add a little to a score and
// can never hold or pause anyone on their own (see scoreFlags).

type Db = pg.Pool | pg.PoolClient;

/** The neighbourhood of an address: the first three parts of IPv4, three groups of IPv6. */
export function neighbourhood(ip: string): string | null {
  const plain = ip.startsWith('::ffff:') && isIPv4(ip.slice(7)) ? ip.slice(7) : ip;
  if (isIPv4(plain)) return plain.split('.').slice(0, 3).join('.');
  if (isIPv6(plain)) {
    const [head = '', tail = ''] = plain.split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const groups = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
    return groups.slice(0, 3).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':');
  }
  return null;
}

function plainAddress(ip: string): string {
  return ip.startsWith('::ffff:') && isIPv4(ip.slice(7)) ? ip.slice(7) : ip.toLowerCase();
}

/** Records that a player was seen from an address, as keyed hashes only. */
export async function recordNetwork(db: Db, key: Buffer, input: { userId: string; ip: string | undefined; event: 'sign_up' | 'sign_in' | 'withdrawal' }) {
  if (!input.ip) return null;
  const net = neighbourhood(input.ip);
  if (!net) return null;
  const ipHash = keyedHash(key, 'ip', plainAddress(input.ip));
  const netHash = keyedHash(key, 'net', net);
  await db.query(`INSERT INTO network_seen (user_id, event, ip_hash, net_hash) VALUES ($1, $2, $3, $4)`, [input.userId, input.event, ipHash, netHash]);
  return { ipHash, netHash };
}

/**
 * Weak network signals after a sign-up or sign-in: many new accounts from one
 * neighbourhood in a short time, or many accounts on one address in a day.
 */
export async function checkNetwork(db: Db, input: { userId: string; ipHash: string; netHash: string; event: string }) {
  const checks = (await configForUser(db, input.userId)).risk.accounts;
  const raised: string[] = [];
  if (input.event === 'sign_up') {
    const burst = await db.query<{ user_id: string }>(
      `SELECT DISTINCT user_id FROM network_seen
       WHERE net_hash = $1 AND event = 'sign_up' AND seen_at > now() - make_interval(mins => $2)`,
      [input.netHash, checks.signup_burst_minutes],
    );
    if (burst.rows.length >= checks.signup_burst_accounts) {
      for (const row of burst.rows) {
        await raiseFlagOnce(db, {
          userId: row.user_id,
          signal: 'network_signup_burst',
          reasons: [`${burst.rows.length} new accounts from the same network area within ${checks.signup_burst_minutes} minutes (can be a busy mobile network).`],
          details: { accounts: burst.rows.length },
        });
      }
      raised.push('network_signup_burst');
    }
  }
  const shared = await db.query<{ n: number }>(
    `SELECT count(DISTINCT user_id)::int AS n FROM network_seen
     WHERE ip_hash = $1 AND seen_at > now() - make_interval(hours => $2)`,
    [input.ipHash, checks.shared_network_hours],
  );
  if (shared.rows[0]!.n >= checks.shared_network_accounts) {
    await raiseFlagOnce(db, {
      userId: input.userId,
      signal: 'shared_network',
      reasons: [`${shared.rows[0]!.n} accounts used the same network address within ${checks.shared_network_hours} hours (common on mobile networks).`],
      details: { accounts: shared.rows[0]!.n },
    });
    raised.push('shared_network');
  }
  return raised;
}

/** The daily clean-up: network records older than the retention period are deleted. */
export async function pruneNetwork(db: Db, retentionDays: number): Promise<number> {
  const result = await db.query(`DELETE FROM network_seen WHERE seen_at < now() - make_interval(days => $1)`, [retentionDays]);
  return result.rowCount ?? 0;
}

import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { appPool, insertUser, ADULT } from '../../test/db.js';

// CLAUDE.md Rule 1: watching an ad-network video never grants Reward Points.

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
  });
}

describe('Rule 1: ad views never reach the points ledger', () => {
  it('no code that reads or writes ad_views also uses the ledger', () => {
    const offenders = sourceFiles('src').filter((path) => {
      const text = readFileSync(path, 'utf8');
      const touchesAds = /\bad_views\b/.test(text);
      const touchesLedger = /ledger\.service|ledger_entries|creditInTransaction|\bcredit\(/.test(text);
      return touchesAds && touchesLedger;
    });
    expect(offenders).toEqual([]);
  });

  it('the ads module never imports the ledger', () => {
    for (const path of sourceFiles('src/modules/ads')) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(/ledger\.service|ledger_entries|creditInTransaction/);
    }
  });

  it('the database refuses a ledger row that points at an ad view', async () => {
    const pool = appPool();
    const userId = await insertUser(pool, ADULT);
    for (const refType of ['ad_view', 'ad_views', 'rewarded_video']) {
      await expect(
        pool.query(
          `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
           VALUES ($1, 'RP', 5, 'round', $2, gen_random_uuid()::text, now())`,
          [userId, refType],
        ),
      ).rejects.toThrow(/check constraint/);
    }
    // The same row with an allowed ref_type is accepted, so the refusal above is the rule.
    await pool.query(
      `INSERT INTO ledger_entries (user_id, currency, amount, reason, ref_type, ref_id, available_at)
       VALUES ($1, 'XP', 5, 'round', 'round', gen_random_uuid()::text, now())`,
      [userId],
    );
    await pool.end();
  });
});

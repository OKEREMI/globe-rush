import type pg from 'pg';
import { withTransaction } from '../../db/postgres.js';
import { generate } from './generators/v1/index.js';
import { itemPoints } from './scoring.js';
import { PUZZLE_TYPES, bandFor, type PuzzleRules } from './rules.types.js';

/** The newest generator code this server can run. */
export const SUPPORTED_GENERATOR = 1;

export interface VersionedRules {
  rules_version: number;
  generator: number;
  rules: PuzzleRules;
}

export class InvalidRulesError extends Error {}

type Db = pg.Pool | pg.PoolClient;

interface RulesRow {
  version: number;
  generator: number;
  rules: PuzzleRules;
}

function toVersioned(row: RulesRow): VersionedRules {
  return { rules_version: row.version, generator: row.generator, rules: row.rules };
}

export async function latestRules(db: Db, maxGenerator: number): Promise<VersionedRules> {
  const result = await db.query<RulesRow>(
    `SELECT version, generator, rules FROM puzzle_rules
     WHERE generator <= $1 ORDER BY version DESC LIMIT 1`,
    [maxGenerator],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error(`No puzzle rules for generator ${maxGenerator}`);
  }
  return toVersioned(row);
}

/** Rounds always use the version recorded on their seed, never the latest. */
export async function rulesByVersion(db: Db, version: number): Promise<VersionedRules> {
  const result = await db.query<RulesRow>(
    'SELECT version, generator, rules FROM puzzle_rules WHERE version = $1',
    [version],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error(`Unknown puzzle rules version ${version}`);
  }
  return toVersioned(row);
}

const SAMPLE_SEEDS = ['0123456789abcdef', 'a1b2c3d4e5f60718', 'deadbeefcafef00d'];

/** A rules file is only accepted if every level of every type actually builds. */
function assertRulesWork(rules: PuzzleRules): void {
  try {
    for (const type of PUZZLE_TYPES) {
      for (let level = rules.levels.min; level <= rules.levels.max; level += 1) {
        const bands: readonly { levels: [number, number]; target_ms: number }[] = rules[type];
        const points = itemPoints(rules, level, 100, bandFor(bands, level).target_ms, 1);
        if (!Number.isInteger(points) || points <= 0) {
          throw new Error(`Bad scoring at level ${level}`);
        }
        SAMPLE_SEEDS.forEach((seed, index) => generate(type, seed, index, level, rules));
      }
    }
  } catch (error) {
    throw new InvalidRulesError(error instanceof Error ? error.message : 'Rules do not work');
  }
}

export function publishRules(
  pool: pg.Pool,
  input: { rules: PuzzleRules; actor: string },
): Promise<VersionedRules> {
  const { rules, actor } = input;
  if (rules.generator !== SUPPORTED_GENERATOR) {
    throw new InvalidRulesError(`Generator ${rules.generator} is not available`);
  }
  if (!rules.daily) throw new InvalidRulesError('Rules need a daily section');
  assertRulesWork(rules);
  return withTransaction(pool, async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('puzzle_rules'))`);
    const previous = await latestRules(client, SUPPORTED_GENERATOR);
    const version = previous.rules_version + 1;
    const stored: PuzzleRules = { ...rules, rules_version: version };
    await client.query(
      'INSERT INTO puzzle_rules (version, generator, rules, changed_by) VALUES ($1, $2, $3, $4)',
      [version, rules.generator, stored, actor],
    );
    await client.query(
      `INSERT INTO audit_log (actor, action, entity, entity_id, before, after)
       VALUES ($1, 'rules.publish', 'puzzle_rules', $2, $3, $4)`,
      [actor, String(version), previous.rules, stored],
    );
    return { rules_version: version, generator: rules.generator, rules: stored };
  });
}

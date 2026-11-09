import pg from 'pg';
import { runner } from 'node-pg-migrate';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Tests need the environment variable ${name}`);
  }
  return value;
}

/** Rebuilds the test database from the migrations before the test run. */
export default async function setup(): Promise<void> {
  const databaseUrl = requiredEnv('TEST_MIGRATION_DATABASE_URL');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('DROP SCHEMA public CASCADE');
    await client.query('CREATE SCHEMA public');
    await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  } finally {
    await client.end();
  }
  await runner({
    databaseUrl,
    dir: 'migrations',
    direction: 'up',
    migrationsTable: 'pgmigrations',
    log: () => {},
  });
}

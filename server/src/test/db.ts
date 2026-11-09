import pg from 'pg';

function connect(variable: string): pg.Pool {
  const connectionString = process.env[variable];
  if (!connectionString) {
    throw new Error(`Tests need the environment variable ${variable}`);
  }
  return new pg.Pool({ connectionString });
}

/** Connects as the limited role the API uses. */
export function appPool(): pg.Pool {
  return connect('TEST_DATABASE_URL');
}

/** Connects as the database owner, to prove guards that bind even the owner. */
export function ownerPool(): pg.Pool {
  return connect('TEST_MIGRATION_DATABASE_URL');
}

export async function insertUser(pool: pg.Pool, adultFrom: string | null): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (country, adult_from) VALUES ('NG', $1) RETURNING id`,
    [adultFrom],
  );
  return result.rows[0]!.id;
}

export const ADULT = '2000-01-01';
export const NOT_YET_ADULT = '2099-01-01';

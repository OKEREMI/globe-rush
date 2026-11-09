import pg from 'pg';

export function createPostgres(databaseUrl: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 2000,
  });
  // Without a listener, losing an idle connection would crash the process.
  pool.on('error', (error) => {
    console.error('PostgreSQL connection error:', error.message);
  });
  return pool;
}

export async function pingPostgres(pool: pg.Pool): Promise<void> {
  await pool.query('SELECT 1');
}

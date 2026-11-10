import { PgBoss } from 'pg-boss';

// Background jobs with pg-boss (decision G27): jobs live in PostgreSQL, in
// the pgboss schema made by migration 0008, so nothing else needs running.

export interface ScheduledJob {
  name: string;
  /** Cron in UTC, e.g. '* * * * *' for every minute. */
  cron: string;
  run: () => Promise<void>;
}

export async function startJobs(connectionString: string, jobs: ScheduledJob[]): Promise<PgBoss> {
  // The app's database login can't create schemas; migration 0008 already did.
  const boss = new PgBoss({ connectionString, schema: 'pgboss', createSchema: false });
  boss.on('error', (error) => console.error('[jobs]', error));
  await boss.start();
  for (const job of jobs) {
    await boss.createQueue(job.name);
    await boss.schedule(job.name, job.cron);
    await boss.work(job.name, async () => {
      await job.run();
    });
  }
  return boss;
}

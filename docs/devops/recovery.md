# Recovery runbook (plain English)

What to do if the database is lost, damaged, or something bad was written to it. The ledger holds players' money, so we keep **two independent kinds of backup** in S3 (Stockholm), both encrypted:

| Backup | How often | Lets us | Kept |
| --- | --- | --- | --- |
| **WAL archive** (pgBackRest) | Continuously, at least every 60 seconds | Rebuild the database **to any second** since the oldest full backup | 4 weeks |
| **Full + differential backups** (pgBackRest) | Full every Sunday 01:00 UTC, differential every other night | The starting point for a restore | 4 weeks |
| **Daily dump** (`pg_dump`, encrypted with openssl) | 02:00 UTC daily | A second, independent copy if pgBackRest itself fails | 35 days |

**How much can we lose?** About **one minute** of writes (the WAL not yet archived) if the server dies. **How long does a restore take?** Roughly 15–30 minutes for a database of a few GB.

Tested: `deploy/scripts/restore-test.sh` runs on every CI build and before every release. It restores to a moment in time and checks that rows written before it came back and rows written after it didn't, then decrypts and restores the daily dump and counts the rows. Repeat the drill on AWS once a month (below).

## Before you start (always)

1. **Stop money moving.** In the console, pause payouts (or stop the API: `docker compose -f deploy/docker-compose.yml stop api`). Players see "Please try again" until it is back.
2. **Write down what happened and when**, in UTC: "bad import at about 14:02 UTC". The restore target is just before that.
3. **Don't delete anything** in S3 or on the server, even if it looks broken.
4. Tell the team (and, if players' money may be affected, plan a message to them later).

## A. Something bad was written (a mistake, a bug, a bad import)

Go back to a moment just **before** it, on the same server.

1. Open a session on the server (EC2 → instance → Connect → **Session Manager**), then `cd /opt/globe-rush/deploy`.
2. Stop the API and the database: `docker compose stop api postgres`.
3. Keep a copy of the current (damaged) database, just in case: `docker run --rm -v globe-rush_pgdata:/from -v /root/pgdata-before-restore:/to --entrypoint cp globe-rush-postgres:17 -a /from/. /to/`.
4. Restore to the moment, written as `YYYY-MM-DD HH:MM:SS+00` (UTC):

   ```bash
   docker compose run --rm --no-deps -u postgres --entrypoint pgbackrest postgres \
     --stanza=globerush --delta --type=time "--target=2027-01-15 14:01:00+00" --target-action=promote restore
   ```
5. Start the database: `docker compose up -d postgres`, wait until `docker compose ps` shows it healthy.
6. **Check before opening up:** in the console (or with `psql`), the newest ledger rows and withdrawals are from before the target, and today's totals look right.
7. Start the API: `docker compose up -d api`; `https://api.playgloberush.com/health` says ok.
8. Take a fresh full backup right away: `scripts/backup.sh full`.

Money already **paid out** after the target time (Flutterwave transfers) is not undone by a restore. Compare Flutterwave's transfer list with our withdrawals after the target, and record any differences with reversal entries, never by editing rows.

## B. The server or its disk is gone

1. Create a new server exactly as in the runbook, "First setup" (step 1 and 3), using the **same** SSM parameters and S3 bucket. Don't run `stanza-create` (the stanza already exists in S3).
2. Restore the latest state: `docker compose run --rm --no-deps -u postgres --entrypoint pgbackrest postgres --stanza=globerush --delta restore` (no `--type`: it replays every archived WAL file).
3. Continue from A.5 (start, check, start the API, fresh full backup). Point the Cloudflare DNS records at the new server's Elastic IP (or move the Elastic IP to it).

## C. pgBackRest itself won't restore (last resort: the daily dump)

1. Download the newest dump: `aws s3 ls s3://<backup bucket>/dumps/ --recursive | tail -3`, then `aws s3 cp s3://<backup bucket>/dumps/<path> /root/latest.dump.enc`.
2. Decrypt and load it into an empty database:

   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -pass file:/etc/globe-rush/dump-passphrase < /root/latest.dump.enc \
     | docker compose exec -T -u postgres postgres pg_restore -d globerush --clean --if-exists
   ```
3. Up to a day of changes can be missing. List payouts made since the dump's time from Flutterwave and in-app activity, and rebuild the missing ledger entries as new, audited entries.

## Monthly drill (on AWS, 20 minutes)

1. Start a throwaway database container on the server with a **different** data folder and restore into it to "an hour ago" (A.4 with a new volume name).
2. Check the row count of `ledger_entries` against the live database at that time.
3. Remove the throwaway container and volume. Note the date and the result in this file's log below.

## Drill log

| Date | Where | Result |
| --- | --- | --- |
| 2026-11-11 | This development machine (local folder repository) | Point-in-time restore: 1,000 of 1,000 rows before the target, none after. Daily dump: 1,500 of 1,500 rows. Passed |
| 2026-11-11 | GitHub Actions (CI) | Same test. Passed |
| 2026-11-12 | Staging server, first `stanza-create` against S3 | **Failed**: the database image had no CA bundle, so pgBackRest couldn't verify S3's TLS certificate. Fixed by installing `ca-certificates` in the image (never by turning verification off); `s3-tls-check.sh` now guards it in every smoke test and CI run |
